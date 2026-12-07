export interface SegmentStat {
  label: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnL: number;
}

export interface BacktestQuantStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number;
  netPnL: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  expectancy: number;
  avgWin: number;
  avgLoss: number;
  payoffRatio: number;
  bestTrade: number;
  worstTrade: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  maxWinStreak: number;
  maxLossStreak: number;
  avgRR: number | null;
  totalR: number | null;
  sharpePerTrade: number;
  recoveryFactor: number;
  top3ConcentrationPct: number | null;
  totalFees: number | null;
  byMonth: SegmentStat[];
  byDayOfWeek: SegmentStat[];
  byHour: SegmentStat[];
  bySide: SegmentStat[];
  bySetupOrInstrument: SegmentStat[];
}

export interface AnalyzedFileAttachment {
  name: string;
  fileType: string;
  sizeBytes: number;
  rowCount: number;
  sheetCount: number;
  sheetNames: string[];
  isBacktest: boolean;
  quickStats?: {
    totalTrades: number;
    winRate: number;
    netPnL: number;
    profitFactor: number;
    maxDrawdown: number;
    expectancy: number;
    maxLossStreak: number;
  };
  digestText: string;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safety guard
const MAX_ROWS_PER_SHEET = 25000;
const MAX_DIGEST_CHARS = 14000;

function toCleanNumber(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed.toLowerCase() === "n/a") {
    return null;
  }
  // Handle accounting negatives like (1,250.50)
  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed.replace(/[₹$€£,\s()%+]/g, "");
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num)) return null;
  return isParenNeg ? -Math.abs(num) : num;
}

function toValidDate(val: unknown): Date | null {
  if (val instanceof Date && !isNaN(val.getTime())) return val;
  if (typeof val === "number" && val > 25000 && val < 90000) {
    // Excel serial date fallback
    const utcDays = Math.floor(val - 25569);
    const ms = utcDays * 86400 * 1000;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "string") {
    const s = val.trim();
    if (!s || s.length < 6) return null;
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d;
    // Try DD/MM/YYYY or DD-MM-YYYY
    const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const month = parseInt(dmy[2], 10) - 1;
      let year = parseInt(dmy[3], 10);
      if (year < 100) year += 2000;
      const hour = dmy[4] ? parseInt(dmy[4], 10) : 0;
      const min = dmy[5] ? parseInt(dmy[5], 10) : 0;
      const parsed = new Date(year, month, day, hour, min);
      if (!isNaN(parsed.getTime())) return parsed;
    }
  }
  return null;
}

function extractHourLabel(timeVal: unknown, dateObj: Date | null): string | null {
  if (typeof timeVal === "string") {
    const m = timeVal.match(/(\d{1,2}):(\d{2})(?:\s*(am|pm))?/i);
    if (m) {
      let hr = parseInt(m[1], 10);
      const ampm = m[3]?.toLowerCase();
      if (ampm === "pm" && hr < 12) hr += 12;
      if (ampm === "am" && hr === 12) hr = 0;
      if (hr >= 0 && hr <= 23) return `${String(hr).padStart(2, "0")}:00`;
    }
  }
  if (timeVal instanceof Date && !isNaN(timeVal.getTime())) {
    return `${String(timeVal.getHours()).padStart(2, "0")}:00`;
  }
  if (dateObj) {
    const h = dateObj.getHours();
    const m = dateObj.getMinutes();
    if (h !== 0 || m !== 0) {
      return `${String(h).padStart(2, "0")}:00`;
    }
  }
  return null;
}

function findColumn(headers: string[], patterns: RegExp[], exclude?: RegExp): string | null {
  for (const pat of patterns) {
    const found = headers.find((h) => {
      if (exclude && exclude.test(h)) return false;
      return pat.test(h);
    });
    if (found) return found;
  }
  return null;
}

function accumulateSegment(
  map: Map<string, { trades: number; wins: number; netPnL: number }>,
  key: string,
  pnl: number,
  isWin: boolean
) {
  const prev = map.get(key) || { trades: 0, wins: 0, netPnL: 0 };
  prev.trades += 1;
  if (isWin) prev.wins += 1;
  prev.netPnL += pnl;
  map.set(key, prev);
}

function toSortedSegments(
  map: Map<string, { trades: number; wins: number; netPnL: number }>,
  sortBy: "pnl" | "label" = "pnl",
  limit = 12
): SegmentStat[] {
  const arr: SegmentStat[] = Array.from(map.entries()).map(([label, v]) => ({
    label,
    trades: v.trades,
    wins: v.wins,
    winRate: v.trades > 0 ? parseFloat(((v.wins / v.trades) * 100).toFixed(1)) : 0,
    netPnL: parseFloat(v.netPnL.toFixed(2)),
  }));

  if (sortBy === "label") {
    arr.sort((a, b) => a.label.localeCompare(b.label));
  } else {
    arr.sort((a, b) => Math.abs(b.netPnL) - Math.abs(a.netPnL));
  }
  return arr.slice(0, limit);
}

function formatCellValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date && !isNaN(v.getTime())) {
    return v.toISOString().replace("T", " ").slice(0, 16);
  }
  const s = String(v).replace(/\s+/g, " ").trim();
  return s.length > 42 ? `${s.slice(0, 39)}...` : s;
}

function summarizeRowsTable(rows: Record<string, unknown>[], headers: string[]): string {
  if (rows.length === 0 || headers.length === 0) return "(empty)";
  const cols = headers.slice(0, 14);
  const headerLine = `| ${cols.join(" | ")} |`;
  const lines = rows.map(
    (r) => `| ${cols.map((c) => formatCellValue(r[c])).join(" | ")} |`
  );
  return [headerLine, ...lines].join("\n");
}

function analyzeTradeSheet(
  rows: Record<string, unknown>[],
  headers: string[]
): { stats: BacktestQuantStats; digest: string } | null {
  if (rows.length < 2) return null;

  const pnlCol = findColumn(
    headers,
    [
      /^(net[_\s-]*)?p\s*[&/n]?\s*l$/i,
      /^net[_\s-]*profit/i,
      /^profit(\s*\/\s*loss)?$/i,
      /^realized/i,
      /^gain(\s*\/\s*loss)?$/i,
      /pnl/i,
      /profit/i,
      /return/i,
    ],
    /cum|total|factor|pct|%|ratio|expect/i
  );

  const fallbackPctCol = !pnlCol
    ? findColumn(headers, [/pnl\s*%/i, /return\s*%/i, /pct/i], /cum/i)
    : null;

  const activePnlCol = pnlCol || fallbackPctCol;
  const outcomeCol = findColumn(headers, [/outcome/i, /result/i, /w\/l/i, /win.?loss/i, /status/i]);

  if (!activePnlCol && !outcomeCol) return null;

  const rrCol = findColumn(headers, [/^r[:/\s_-]*r$/i, /r.?multiple/i, /risk.?reward/i]);
  const dateCol = findColumn(headers, [
    /entry.?date/i,
    /entry.?time/i,
    /open.?time/i,
    /^date$/i,
    /timestamp/i,
    /date/i,
    /time/i,
  ]);
  const timeCol = findColumn(headers, [/entry.?time/i, /^time$/i, /exit.?time/i, /hour/i]);
  const instrumentCol = findColumn(headers, [/symbol/i, /instrument/i, /ticker/i, /pair/i, /scrip/i, /asset/i, /stock/i]);
  const sideCol = findColumn(headers, [/side/i, /direction/i, /bias/i, /action/i, /long.?short/i, /type/i]);
  const setupCol = findColumn(headers, [/setup/i, /strategy/i, /signal/i, /pattern/i, /tag/i, /timeframe/i]);
  const feesCol = findColumn(headers, [/fee/i, /commission/i, /brokerage/i, /charge/i]);

  const pnls: number[] = [];
  const rValues: number[] = [];
  const rowPairs: { idx: number; pnl: number; row: Record<string, unknown> }[] = [];

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let totalFees = 0;
  let hasFees = false;

  let curWinStreak = 0;
  let curLossStreak = 0;
  let maxWinStreak = 0;
  let maxLossStreak = 0;

  let cumPnL = 0;
  let peakPnL = 0;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;

  const monthMap = new Map<string, { trades: number; wins: number; netPnL: number }>();
  const dowMap = new Map<string, { trades: number; wins: number; netPnL: number }>();
  const hourMap = new Map<string, { trades: number; wins: number; netPnL: number }>();
  const sideMap = new Map<string, { trades: number; wins: number; netPnL: number }>();
  const setupMap = new Map<string, { trades: number; wins: number; netPnL: number }>();

  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let pnlVal = activePnlCol ? toCleanNumber(r[activePnlCol]) : null;
    const outcomeStr = outcomeCol ? String(r[outcomeCol] ?? "").trim().toUpperCase() : "";

    if (pnlVal === null && !outcomeStr) continue;
    if (pnlVal === null) {
      pnlVal = outcomeStr.startsWith("W") ? 1 : outcomeStr.startsWith("L") ? -1 : 0;
    }

    const isWin = pnlVal > 0 || (pnlVal === 0 && outcomeStr.startsWith("W"));
    const isLoss = pnlVal < 0 || (pnlVal === 0 && outcomeStr.startsWith("L"));

    pnls.push(pnlVal);
    rowPairs.push({ idx: i, pnl: pnlVal, row: r });

    if (isWin) {
      wins++;
      grossProfit += pnlVal;
      curWinStreak++;
      curLossStreak = 0;
      if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
    } else if (isLoss) {
      losses++;
      grossLoss += Math.abs(pnlVal);
      curLossStreak++;
      curWinStreak = 0;
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
    } else {
      breakeven++;
      curWinStreak = 0;
      curLossStreak = 0;
    }

    cumPnL += pnlVal;
    if (cumPnL > peakPnL) peakPnL = cumPnL;
    const dd = peakPnL - cumPnL;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
      maxDrawdownPct = peakPnL > 0 ? (dd / peakPnL) * 100 : 0;
    }

    if (rrCol) {
      const rv = toCleanNumber(r[rrCol]);
      if (rv !== null) rValues.push(rv);
    }
    if (feesCol) {
      const fv = toCleanNumber(r[feesCol]);
      if (fv !== null) {
        totalFees += Math.abs(fv);
        hasFees = true;
      }
    }

    const dateObj = dateCol ? toValidDate(r[dateCol]) : null;
    if (dateObj) {
      const ym = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}`;
      accumulateSegment(monthMap, ym, pnlVal, isWin);
      accumulateSegment(dowMap, DAYS[dateObj.getDay()], pnlVal, isWin);
    }

    const hourLbl = extractHourLabel(timeCol ? r[timeCol] : null, dateObj);
    if (hourLbl) {
      accumulateSegment(hourMap, hourLbl, pnlVal, isWin);
    }

    if (sideCol) {
      const sideVal = String(r[sideCol] ?? "").trim().toUpperCase();
      if (sideVal && sideVal.length <= 24) {
        accumulateSegment(sideMap, sideVal, pnlVal, isWin);
      }
    }

    const segCol = setupCol || instrumentCol;
    if (segCol) {
      const lbl = String(r[segCol] ?? "").trim();
      if (lbl && lbl.length <= 40) {
        accumulateSegment(setupMap, lbl, pnlVal, isWin);
      }
    }
  }

  const totalTrades = pnls.length;
  if (totalTrades < 2) return null;

  const netPnL = cumPnL;
  const winRate = (wins / totalTrades) * 100;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 999 : 0;
  const expectancy = netPnL / totalTrades;
  const avgWin = wins > 0 ? grossProfit / wins : 0;
  const avgLoss = losses > 0 ? grossLoss / losses : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : 0;

  const sortedDesc = [...rowPairs].sort((a, b) => b.pnl - a.pnl);
  const bestTrade = sortedDesc[0]?.pnl ?? 0;
  const worstTrade = sortedDesc[sortedDesc.length - 1]?.pnl ?? 0;

  // Outlier concentration: share of Net PnL generated by Top 3 winning trades
  const top3Sum = sortedDesc
    .slice(0, 3)
    .filter((x) => x.pnl > 0)
    .reduce((s, x) => s + x.pnl, 0);
  const top3ConcentrationPct =
    netPnL > 0 ? parseFloat(((top3Sum / netPnL) * 100).toFixed(1)) : null;

  // Trade-level Sharpe-like ratio (mean / stdDev)
  const variance =
    pnls.reduce((acc, x) => acc + Math.pow(x - expectancy, 2), 0) / totalTrades;
  const stdDev = Math.sqrt(variance);
  const sharpePerTrade = stdDev > 0 ? parseFloat((expectancy / stdDev).toFixed(2)) : 0;
  const recoveryFactor = maxDrawdown > 0 ? parseFloat((netPnL / maxDrawdown).toFixed(2)) : 0;

  const avgRR =
    rValues.length > 0
      ? parseFloat((rValues.reduce((a, b) => a + b, 0) / rValues.length).toFixed(2))
      : null;
  const totalR =
    rValues.length > 0 ? parseFloat(rValues.reduce((a, b) => a + b, 0).toFixed(2)) : null;

  const stats: BacktestQuantStats = {
    totalTrades,
    wins,
    losses,
    breakeven,
    winRate: parseFloat(winRate.toFixed(1)),
    netPnL: parseFloat(netPnL.toFixed(2)),
    grossProfit: parseFloat(grossProfit.toFixed(2)),
    grossLoss: parseFloat(grossLoss.toFixed(2)),
    profitFactor: parseFloat(profitFactor.toFixed(2)),
    expectancy: parseFloat(expectancy.toFixed(2)),
    avgWin: parseFloat(avgWin.toFixed(2)),
    avgLoss: parseFloat(avgLoss.toFixed(2)),
    payoffRatio: parseFloat(payoffRatio.toFixed(2)),
    bestTrade: parseFloat(bestTrade.toFixed(2)),
    worstTrade: parseFloat(worstTrade.toFixed(2)),
    maxDrawdown: parseFloat(maxDrawdown.toFixed(2)),
    maxDrawdownPct: parseFloat(maxDrawdownPct.toFixed(1)),
    maxWinStreak,
    maxLossStreak,
    avgRR,
    totalR,
    sharpePerTrade,
    recoveryFactor,
    top3ConcentrationPct,
    totalFees: hasFees ? parseFloat(totalFees.toFixed(2)) : null,
    byMonth: toSortedSegments(monthMap, "label", 24),
    byDayOfWeek: toSortedSegments(dowMap, "pnl", 7),
    byHour: toSortedSegments(hourMap, "label", 16),
    bySide: toSortedSegments(sideMap, "pnl", 6),
    bySetupOrInstrument: toSortedSegments(setupMap, "pnl", 10),
  };

  const fmtSeg = (list: SegmentStat[]) =>
    list
      .map(
        (s) =>
          `  • ${s.label}: ${s.trades} trades | WR ${s.winRate}% | Net ${s.netPnL >= 0 ? "+" : ""}${s.netPnL}`
      )
      .join("\n");

  const sampleTopWinners = sortedDesc.slice(0, 4).map((x) => x.row);
  const sampleWorstLosers = sortedDesc.slice(-4).reverse().map((x) => x.row);
  const sampleFirstRows = rows.slice(0, 10);
  const sampleRecentRows = rows.length > 10 ? rows.slice(-8) : [];

  const parts: string[] = [
    `[EXACT QUANT BACKTEST METRICS — PRE-COMPUTED OVER ALL ${totalTrades} TRADES]`,
    `Detected Columns -> PnL: "${activePnlCol || outcomeCol}" | Date: "${dateCol || "none"}" | Instrument: "${instrumentCol || "none"}" | Setup: "${setupCol || "none"}" | Side: "${sideCol || "none"}"`,
    `• Total Trades: ${totalTrades} (Wins: ${wins}, Losses: ${losses}, BE: ${breakeven})`,
    `• Win Rate: ${stats.winRate}% | Profit Factor: ${stats.profitFactor >= 999 ? "∞" : stats.profitFactor}`,
    `• Net PnL: ${stats.netPnL >= 0 ? "+" : ""}${stats.netPnL} | Gross Profit: +${stats.grossProfit} | Gross Loss: -${stats.grossLoss}`,
    `• Expectancy/Trade: ${stats.expectancy >= 0 ? "+" : ""}${stats.expectancy} | Avg Win: +${stats.avgWin} | Avg Loss: -${stats.avgLoss} | Payoff Ratio: ${stats.payoffRatio}:1`,
    `• Max Drawdown: -${stats.maxDrawdown} (${stats.maxDrawdownPct}% from peak) | Recovery Factor: ${stats.recoveryFactor} | Trade Sharpe: ${stats.sharpePerTrade}`,
    `• Streaks -> Max Win Streak: ${stats.maxWinStreak} | Max Consecutive Losses: ${stats.maxLossStreak}`,
    `• Extremes -> Best Trade: +${stats.bestTrade} | Worst Trade: ${stats.worstTrade}${
      stats.top3ConcentrationPct !== null
        ? ` | Top 3 Outliers Share of Net Profit: ${stats.top3ConcentrationPct}%`
        : ""
    }`,
  ];

  if (stats.avgRR !== null) {
    parts.push(`• R-Multiples -> Avg R: ${stats.avgRR}R | Total R: ${stats.totalR}R`);
  }
  if (stats.totalFees !== null) {
    parts.push(`• Total Fees/Brokerage Recorded: ${stats.totalFees}`);
  }

  if (stats.byMonth.length > 0) {
    parts.push(`\n[MONTHLY BREAKDOWN]\n${fmtSeg(stats.byMonth)}`);
  }
  if (stats.byDayOfWeek.length > 0) {
    parts.push(`\n[DAY OF WEEK BREAKDOWN]\n${fmtSeg(stats.byDayOfWeek)}`);
  }
  if (stats.byHour.length > 0) {
    parts.push(`\n[HOURLY / SESSION BREAKDOWN]\n${fmtSeg(stats.byHour)}`);
  }
  if (stats.bySide.length > 0) {
    parts.push(`\n[DIRECTION / SIDE BREAKDOWN]\n${fmtSeg(stats.bySide)}`);
  }
  if (stats.bySetupOrInstrument.length > 0) {
    parts.push(`\n[TOP SETUPS / INSTRUMENTS]\n${fmtSeg(stats.bySetupOrInstrument)}`);
  }

  parts.push(`\n[TOP 4 WINNING TRADES]\n${summarizeRowsTable(sampleTopWinners, headers)}`);
  parts.push(`\n[WORST 4 LOSING TRADES]\n${summarizeRowsTable(sampleWorstLosers, headers)}`);
  parts.push(`\n[FIRST 10 ROWS SAMPLE]\n${summarizeRowsTable(sampleFirstRows, headers)}`);
  if (sampleRecentRows.length > 0) {
    parts.push(`\n[LATEST 8 ROWS SAMPLE]\n${summarizeRowsTable(sampleRecentRows, headers)}`);
  }

  return { stats, digest: parts.join("\n") };
}

function summarizeGenericSheet(
  sheetName: string,
  rows: Record<string, unknown>[],
  headers: string[]
): string {
  if (rows.length === 0) return `Sheet "${sheetName}": (empty)`;
  const colProfiles = headers.slice(0, 16).map((h) => {
    const nums: number[] = [];
    const distinct = new Set<string>();
    for (let i = 0; i < Math.min(rows.length, 5000); i++) {
      const val = rows[i][h];
      const n = toCleanNumber(val);
      if (n !== null) nums.push(n);
      else if (val !== null && val !== undefined && String(val).trim()) {
        distinct.add(String(val).trim());
      }
    }
    if (nums.length >= Math.max(2, rows.length * 0.4)) {
      const sum = nums.reduce((a, b) => a + b, 0);
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const avg = sum / nums.length;
      return `  • ${h} [numeric, ${nums.length} vals]: min=${min.toFixed(2)}, max=${max.toFixed(2)}, avg=${avg.toFixed(2)}, sum=${sum.toFixed(2)}`;
    }
    const sampleCats = Array.from(distinct).slice(0, 5).join(", ");
    return `  • ${h} [text, ${distinct.size} unique]: ${sampleCats || "empty"}`;
  });

  const headSample = rows.slice(0, 12);
  const tailSample = rows.length > 15 ? rows.slice(-5) : [];

  return [
    `Sheet "${sheetName}" (${rows.length} rows × ${headers.length} columns)`,
    `Columns Summary:\n${colProfiles.join("\n")}`,
    `Sample Rows (first ${headSample.length}):\n${summarizeRowsTable(headSample, headers)}`,
    tailSample.length > 0
      ? `Trailing Rows (last ${tailSample.length}):\n${summarizeRowsTable(tailSample, headers)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function analyzeUploadedFile(file: File): Promise<AnalyzedFileAttachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File is larger than 15 MB. Please upload a file under 15 MB.");
  }

  const ext = (file.name.split(".").pop() || "").toLowerCase();

  // Plain text / Markdown / JSON / Log files
  if (["txt", "md", "log", "json"].includes(ext)) {
    const rawText = await file.text();
    if (ext === "json") {
      try {
        const parsed = JSON.parse(rawText);
        if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
          const rows = parsed.slice(0, MAX_ROWS_PER_SHEET) as Record<string, unknown>[];
          const headers = Array.from(
            new Set(rows.slice(0, 50).flatMap((r) => Object.keys(r || {})))
          );
          const tradeAnalysis = analyzeTradeSheet(rows, headers);
          const digest = tradeAnalysis
            ? tradeAnalysis.digest
            : summarizeGenericSheet("JSON Array", rows, headers);

          return {
            name: file.name,
            fileType: "json",
            sizeBytes: file.size,
            rowCount: parsed.length,
            sheetCount: 1,
            sheetNames: ["JSON"],
            isBacktest: Boolean(tradeAnalysis),
            quickStats: tradeAnalysis
              ? {
                  totalTrades: tradeAnalysis.stats.totalTrades,
                  winRate: tradeAnalysis.stats.winRate,
                  netPnL: tradeAnalysis.stats.netPnL,
                  profitFactor: tradeAnalysis.stats.profitFactor,
                  maxDrawdown: tradeAnalysis.stats.maxDrawdown,
                  expectancy: tradeAnalysis.stats.expectancy,
                  maxLossStreak: tradeAnalysis.stats.maxLossStreak,
                }
              : undefined,
            digestText: digest.slice(0, MAX_DIGEST_CHARS),
          };
        }
      } catch {
        // fallback to raw text snippet
      }
    }

    const lines = rawText.split(/\r?\n/);
    const digest =
      rawText.length > MAX_DIGEST_CHARS
        ? `${rawText.slice(0, 10000)}\n\n...[truncated ${rawText.length - 12000} chars]...\n\n${rawText.slice(-2000)}`
        : rawText;

    return {
      name: file.name,
      fileType: ext || "txt",
      sizeBytes: file.size,
      rowCount: lines.length,
      sheetCount: 1,
      sheetNames: ["Text"],
      isBacktest: false,
      digestText: `File "${file.name}" (${lines.length} lines):\n${digest}`,
    };
  }

  // Spreadsheets (.xlsx, .xls, .xlsm, .ods, .csv, .tsv) via lazy-loaded SheetJS
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: "array",
    cellDates: true,
    dense: false,
  });

  const sheetNames = workbook.SheetNames.slice(0, 6);
  if (sheetNames.length === 0) {
    throw new Error("The uploaded workbook contains no readable sheets.");
  }

  let totalRows = 0;
  let primaryBacktest: { stats: BacktestQuantStats; digest: string; sheetName: string } | null = null;
  const sheetSections: string[] = [];

  for (const sName of sheetNames) {
    const ws = workbook.Sheets[sName];
    if (!ws) continue;

    const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: "",
      raw: true,
    });

    const cappedRows = rawJson.slice(0, MAX_ROWS_PER_SHEET);
    totalRows += rawJson.length;

    if (cappedRows.length === 0) continue;
    const headers = Object.keys(cappedRows[0]).filter((h) => h && !h.startsWith("__EMPTY"));
    const allHeaders = headers.length > 0 ? headers : Object.keys(cappedRows[0]);

    const bt = analyzeTradeSheet(cappedRows, allHeaders);
    if (bt && (!primaryBacktest || bt.stats.totalTrades > primaryBacktest.stats.totalTrades)) {
      primaryBacktest = { ...bt, sheetName: sName };
      sheetSections.push(`=== SHEET: "${sName}" (${rawJson.length} rows) ===\n${bt.digest}`);
    } else {
      sheetSections.push(
        `=== SHEET: "${sName}" ===\n${summarizeGenericSheet(sName, cappedRows, allHeaders)}`
      );
    }
  }

  if (totalRows === 0) {
    throw new Error("No data rows found inside this spreadsheet.");
  }

  const combinedHeader = `ATTACHED FILE: "${file.name}" (${ext.toUpperCase()}, ${(
    file.size / 1024
  ).toFixed(1)} KB, ${workbook.SheetNames.length} sheet(s): [${workbook.SheetNames.join(
    ", "
  )}], ${totalRows} total rows)\n\n`;

  const digestText = (combinedHeader + sheetSections.join("\n\n")).slice(0, MAX_DIGEST_CHARS);

  return {
    name: file.name,
    fileType: ext || "xlsx",
    sizeBytes: file.size,
    rowCount: totalRows,
    sheetCount: workbook.SheetNames.length,
    sheetNames: workbook.SheetNames,
    isBacktest: Boolean(primaryBacktest),
    quickStats: primaryBacktest
      ? {
          totalTrades: primaryBacktest.stats.totalTrades,
          winRate: primaryBacktest.stats.winRate,
          netPnL: primaryBacktest.stats.netPnL,
          profitFactor: primaryBacktest.stats.profitFactor,
          maxDrawdown: primaryBacktest.stats.maxDrawdown,
          expectancy: primaryBacktest.stats.expectancy,
          maxLossStreak: primaryBacktest.stats.maxLossStreak,
        }
      : undefined,
    digestText,
  };
}
