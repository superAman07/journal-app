"use client";

import { convertPnlToInr, isIndianMarket } from "@/lib/utils/currency";

export interface ExportJournalOptions {
  trades: any[];
  rate?: number;
  includeScreenshotsInJson?: boolean;
  includeScreenshotsInPdf?: boolean;
  scopeLabel?: string;
}

export interface FlattenedJournalRow {
  "Trade #": number;
  Date: string;
  "Entry Time": string;
  "Exit Time": string;
  Market: string;
  Instrument: string;
  Session: string;
  "Playbook Strategy": string;
  Setup: string;
  Bias: string;
  "Planned Entry": number | string;
  "Actual Entry": number | string;
  "Stop Loss": number | string;
  Target: number | string;
  "Actual Exit": number | string;
  "Expected R:R": number | string;
  "Actual R:R": number | string;
  "R-Multiple": number | string;
  "Position Size": number | string;
  "Risk %": number | string;
  Slippage: number | string;
  "Late Entry": string;
  "Early Entry": string;
  "Option Action": string;
  "Option Type": string;
  "Strike Price": number | string;
  "Spot Price": number | string;
  "Option Expiry": string;
  "Lot Size": number | string;
  "No. of Lots": number | string;
  "Option Points": number | string;
  Outcome: string;
  "Exit Reason": string;
  "Rules Followed": string;
  "Rule Break Reason": string;
  Currency: string;
  "Net PnL": number;
  "Net PnL (INR)": number;
  "Before Emotions": string;
  "Before Mindset": string;
  "During Emotions": string;
  "During Mindset": string;
  "After Emotions": string;
  "After Mindset": string;
  "Mistakes Tagged": string;
  "Rule Checklist": string;
  "Reflection Notes": string;
  "Screenshots Count": number;
  "Trade ID": string;
}

function formatDateOnly(val: any): string {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toISOString().split("T")[0];
}

function formatTimeOnly(val: any): string {
  if (!val) return "";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function emotionsForStage(emotions: any[], stage: "BEFORE" | "DURING" | "AFTER"): string {
  if (!Array.isArray(emotions)) return "";
  return emotions
    .filter((e) => (e?.stage || "").toUpperCase() === stage)
    .map((e) => e.emotion)
    .filter(Boolean)
    .join(", ");
}

function formatRuleChecklist(ruleCompliance: any[]): string {
  if (!Array.isArray(ruleCompliance) || ruleCompliance.length === 0) return "";
  return ruleCompliance
    .map((rc) => `${rc.followed ? "[PASS]" : "[BREAK]"} ${rc.ruleText}`)
    .join(" | ");
}

function formatMistakes(mistakes: any[]): string {
  if (!Array.isArray(mistakes) || mistakes.length === 0) return "";
  return mistakes.map((m) => m?.mistake || m).filter(Boolean).join(", ");
}

export function flattenTradesForFullExport(
  trades: any[],
  rate = 85
): FlattenedJournalRow[] {
  return trades.map((t, index) => {
    const isInr = isIndianMarket(t.market || "");
    const pnl = Number(t.pnl || 0);
    const pnlInr = parseFloat(convertPnlToInr(pnl, t.market || "", rate).toFixed(2));
    const rr = t.actualRR ?? t.rMultiple ?? 0;

    return {
      "Trade #": index + 1,
      Date: formatDateOnly(t.date),
      "Entry Time": formatTimeOnly(t.entryTime),
      "Exit Time": formatTimeOnly(t.exitTime),
      Market: t.market || "",
      Instrument: t.instrument || "",
      Session: t.session || "",
      "Playbook Strategy": t.strategy?.name || "",
      Setup: t.setup || "",
      Bias: t.bias || "",
      "Planned Entry": t.plannedEntry ?? "",
      "Actual Entry": t.actualEntry ?? "",
      "Stop Loss": t.stopLoss ?? "",
      Target: t.target ?? "",
      "Actual Exit": t.actualExit ?? "",
      "Expected R:R": t.expectedRR ?? "",
      "Actual R:R": rr,
      "R-Multiple": t.rMultiple ?? rr,
      "Position Size": t.positionSize ?? "",
      "Risk %": t.riskPercent ?? "",
      Slippage: t.slippage ?? 0,
      "Late Entry": t.isLateEntry ? "Yes" : "No",
      "Early Entry": t.isEarlyEntry ? "Yes" : "No",
      "Option Action": t.optionAction || "",
      "Option Type": t.optionType || "",
      "Strike Price": t.strikePrice ?? "",
      "Spot Price": t.spotPrice ?? "",
      "Option Expiry": t.optionExpiry || "",
      "Lot Size": t.lotSize ?? "",
      "No. of Lots": t.numberOfLots ?? "",
      "Option Points": t.optionPoints ?? "",
      Outcome: t.outcome || "",
      "Exit Reason": t.exitReason || "",
      "Rules Followed": t.rulesFollowed === false ? "No" : "Yes",
      "Rule Break Reason": t.ruleBreakReason || "",
      Currency: isInr ? "INR" : "USD",
      "Net PnL": parseFloat(pnl.toFixed(2)),
      "Net PnL (INR)": pnlInr,
      "Before Emotions": emotionsForStage(t.emotions, "BEFORE"),
      "Before Mindset": t.mindsetBefore || "",
      "During Emotions": emotionsForStage(t.emotions, "DURING"),
      "During Mindset": t.mindsetDuring || "",
      "After Emotions": emotionsForStage(t.emotions, "AFTER"),
      "After Mindset": t.mindsetAfter || "",
      "Mistakes Tagged": formatMistakes(t.mistakes),
      "Rule Checklist": formatRuleChecklist(t.ruleCompliance),
      "Reflection Notes": t.notes || "",
      "Screenshots Count": Array.isArray(t.screenshots) ? t.screenshots.length : 0,
      "Trade ID": t.id || "",
    };
  });
}

function computeExportSummary(trades: any[], rate = 85) {
  const total = trades.length;
  const wins = trades.filter((t) => t.outcome === "WIN").length;
  const losses = trades.filter((t) => t.outcome === "LOSS").length;
  const be = total - wins - losses;
  const winRate = total > 0 ? parseFloat(((wins / total) * 100).toFixed(1)) : 0;

  let grossProfitInr = 0;
  let grossLossInr = 0;
  let netPnLInr = 0;
  let rrSum = 0;
  let rulesFollowedCount = 0;

  for (const t of trades) {
    const pnlInr = convertPnlToInr(Number(t.pnl || 0), t.market || "", rate);
    netPnLInr += pnlInr;
    if (pnlInr > 0) grossProfitInr += pnlInr;
    else if (pnlInr < 0) grossLossInr += Math.abs(pnlInr);
    rrSum += Number(t.actualRR ?? t.rMultiple ?? 0);
    if (t.rulesFollowed !== false) rulesFollowedCount++;
  }

  const profitFactor =
    grossLossInr > 0
      ? parseFloat((grossProfitInr / grossLossInr).toFixed(2))
      : grossProfitInr > 0
      ? 999
      : 0;

  const avgRR = total > 0 ? parseFloat((rrSum / total).toFixed(2)) : 0;
  const ruleFollowRate =
    total > 0 ? parseFloat(((rulesFollowedCount / total) * 100).toFixed(1)) : 100;

  const sortedDates = trades
    .map((t) => formatDateOnly(t.date))
    .filter(Boolean)
    .sort();

  return {
    total,
    wins,
    losses,
    be,
    winRate,
    netPnLInr: parseFloat(netPnLInr.toFixed(2)),
    grossProfitInr: parseFloat(grossProfitInr.toFixed(2)),
    grossLossInr: parseFloat(grossLossInr.toFixed(2)),
    profitFactor,
    avgRR,
    ruleFollowRate,
    firstDate: sortedDates[0] || "—",
    lastDate: sortedDates[sortedDates.length - 1] || "—",
  };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportJournalToExcel({
  trades,
  rate = 85,
  scopeLabel = "All Trades",
}: ExportJournalOptions) {
  if (!trades || trades.length === 0) return;

  const XLSX = await import("xlsx");
  const flatRows = flattenTradesForFullExport(trades, rate);
  const summary = computeExportSummary(trades, rate);
  const today = new Date().toISOString().split("T")[0];

  const wb = XLSX.utils.book_new();

  // Sheet 1: Executive Summary & KPIs
  const summaryRows = [
    { Metric: "Export Scope", Value: scopeLabel },
    { Metric: "Exported On", Value: new Date().toLocaleString() },
    { Metric: "Date Range", Value: `${summary.firstDate} to ${summary.lastDate}` },
    { Metric: "Total Trades", Value: summary.total },
    { Metric: "Wins", Value: summary.wins },
    { Metric: "Losses", Value: summary.losses },
    { Metric: "Breakeven", Value: summary.be },
    { Metric: "Win Rate (%)", Value: `${summary.winRate}%` },
    { Metric: "Net P&L (INR Normalized)", Value: summary.netPnLInr },
    { Metric: "Gross Profit (INR)", Value: summary.grossProfitInr },
    { Metric: "Gross Loss (INR)", Value: -summary.grossLossInr },
    { Metric: "Profit Factor", Value: summary.profitFactor >= 999 ? "∞" : summary.profitFactor },
    { Metric: "Average R-Multiple", Value: `${summary.avgRR}R` },
    { Metric: "Rule Adherence Rate (%)", Value: `${summary.ruleFollowRate}%` },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary["!cols"] = [{ wch: 28 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Summary & KPIs");

  // Sheet 2: Complete Trade Journal (All 49 Columns)
  const wsFull = XLSX.utils.json_to_sheet(flatRows);
  const fullHeaders = Object.keys(flatRows[0] || {});
  wsFull["!cols"] = fullHeaders.map((h) => ({
    wch: Math.min(44, Math.max(12, h.length + 4)),
  }));
  XLSX.utils.book_append_sheet(wb, wsFull, "Full Trade Journal");

  // Sheet 3: 3-Phase Psychology & Notes
  const psychRows = flatRows.map((r) => ({
    "Trade #": r["Trade #"],
    Date: r.Date,
    Instrument: r.Instrument,
    Setup: r.Setup,
    Outcome: r.Outcome,
    "Net PnL": `${r.Currency} ${r["Net PnL"]}`,
    "Rules Followed": r["Rules Followed"],
    "Rule Break Reason": r["Rule Break Reason"],
    "Before Emotions": r["Before Emotions"],
    "Before Mindset": r["Before Mindset"],
    "During Emotions": r["During Emotions"],
    "During Mindset": r["During Mindset"],
    "After Emotions": r["After Emotions"],
    "After Mindset": r["After Mindset"],
    "Mistakes Tagged": r["Mistakes Tagged"],
    "Rule Checklist": r["Rule Checklist"],
    "Reflection Notes": r["Reflection Notes"],
  }));
  const wsPsych = XLSX.utils.json_to_sheet(psychRows);
  wsPsych["!cols"] = Object.keys(psychRows[0] || {}).map((h) => ({
    wch: h.includes("Mindset") || h.includes("Notes") || h.includes("Checklist") ? 38 : 16,
  }));
  XLSX.utils.book_append_sheet(wb, wsPsych, "Psychology & Mindset");

  // Sheet 4: Strategy / Setup Breakdown
  const stratMap = new Map<string, { trades: number; wins: number; netInr: number; rrSum: number }>();
  for (const t of trades) {
    const key = t.strategy?.name || t.setup || "Unspecified";
    const prev = stratMap.get(key) || { trades: 0, wins: 0, netInr: 0, rrSum: 0 };
    prev.trades += 1;
    if (t.outcome === "WIN") prev.wins += 1;
    prev.netInr += convertPnlToInr(Number(t.pnl || 0), t.market || "", rate);
    prev.rrSum += Number(t.actualRR ?? t.rMultiple ?? 0);
    stratMap.set(key, prev);
  }
  const stratRows = Array.from(stratMap.entries())
    .map(([name, v]) => ({
      "Strategy / Setup": name,
      Trades: v.trades,
      Wins: v.wins,
      "Win Rate (%)": parseFloat(((v.wins / v.trades) * 100).toFixed(1)),
      "Avg R:R": parseFloat((v.rrSum / v.trades).toFixed(2)),
      "Net PnL (INR)": parseFloat(v.netInr.toFixed(2)),
    }))
    .sort((a, b) => b["Net PnL (INR)"] - a["Net PnL (INR)"]);
  const wsStrat = XLSX.utils.json_to_sheet(stratRows);
  wsStrat["!cols"] = [{ wch: 30 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 12 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsStrat, "Strategy Breakdown");

  const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  triggerBlobDownload(blob, `TradingOS_Full_Journal_${today}.xlsx`);
}

export function exportJournalToCSV({ trades, rate = 85 }: ExportJournalOptions) {
  if (!trades || trades.length === 0) return;

  const flatRows = flattenTradesForFullExport(trades, rate);
  const headers = Object.keys(flatRows[0]);
  const csvRows = [
    headers.join(","),
    ...flatRows.map((row) =>
      headers
        .map((h) => {
          const val = (row as unknown as Record<string, unknown>)[h];
          const str = val === null || val === undefined ? "" : String(val);
          return str.includes(",") || str.includes('"') || str.includes("\n")
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        })
        .join(",")
    ),
  ];

  // UTF-8 BOM ensures Excel properly renders ₹ and emojis
  const csvContent = "\uFEFF" + csvRows.join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(blob, `TradingOS_Full_Journal_${new Date().toISOString().split("T")[0]}.csv`);
}

export function exportJournalToJSON({
  trades,
  rate = 85,
  includeScreenshotsInJson = true,
  scopeLabel = "All Trades",
}: ExportJournalOptions) {
  if (!trades || trades.length === 0) return;

  const summary = computeExportSummary(trades, rate);
  const payload = {
    app: "Trading OS",
    exportedAt: new Date().toISOString(),
    scope: scopeLabel,
    summary,
    trades: trades.map((t) => ({
      ...t,
      screenshots: includeScreenshotsInJson
        ? t.screenshots || []
        : (t.screenshots || []).map((s: any) => ({
            id: s.id,
            stage: s.stage,
            caption: s.caption,
          })),
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8;",
  });
  triggerBlobDownload(blob, `TradingOS_Journal_Backup_${new Date().toISOString().split("T")[0]}.json`);
}

function escapeHtml(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function exportJournalToPDF({
  trades,
  rate = 85,
  includeScreenshotsInPdf = false,
  scopeLabel = "All Trades",
}: ExportJournalOptions) {
  if (!trades || trades.length === 0) return;

  const summary = computeExportSummary(trades, rate);
  const flatRows = flattenTradesForFullExport(trades, rate);

  const cardsHtml = trades
    .map((t, i) => {
      const row = flatRows[i];
      const isWin = t.outcome === "WIN";
      const isLoss = t.outcome === "LOSS";
      const pnlColor = isWin ? "#10b981" : isLoss ? "#ef4444" : "#64748b";
      const screenshots = Array.isArray(t.screenshots) ? t.screenshots : [];

      return `
      <div class="trade-card">
        <div class="trade-head">
          <div>
            <span class="trade-num">#${row["Trade #"]}</span>
            <strong class="instrument">${escapeHtml(row.Instrument)}</strong>
            <span class="pill">${escapeHtml(row.Market)}</span>
            <span class="pill">${escapeHtml(row.Session)}</span>
            ${row["Playbook Strategy"] ? `<span class="pill accent">${escapeHtml(row["Playbook Strategy"])}</span>` : ""}
          </div>
          <div style="text-align:right;">
            <span class="outcome" style="color:${pnlColor};">${escapeHtml(row.Outcome)} · ${row["Net PnL"] >= 0 ? "+" : ""}${escapeHtml(row.Currency)} ${escapeHtml(row["Net PnL"])}</span>
            <div class="sub-meta">${escapeHtml(row.Date)} ${row["Entry Time"] ? `· ${escapeHtml(row["Entry Time"])}–${escapeHtml(row["Exit Time"] || "?")}` : ""}</div>
          </div>
        </div>

        <div class="grid-metrics">
          <div><span>Setup</span><strong>${escapeHtml(row.Setup || "—")}</strong></div>
          <div><span>Bias</span><strong>${escapeHtml(row.Bias || "—")}</strong></div>
          <div><span>Planned / Actual Entry</span><strong>${escapeHtml(row["Planned Entry"] || "—")} / ${escapeHtml(row["Actual Entry"])}</strong></div>
          <div><span>SL / Target / Exit</span><strong>${escapeHtml(row["Stop Loss"])} / ${escapeHtml(row.Target)} / ${escapeHtml(row["Actual Exit"])}</strong></div>
          <div><span>Expected / Actual R:R</span><strong>${escapeHtml(row["Expected R:R"])}R / ${escapeHtml(row["Actual R:R"])}R</strong></div>
          <div><span>Size / Risk% / Slip</span><strong>${escapeHtml(row["Position Size"])} · ${escapeHtml(row["Risk %"])}% · ${escapeHtml(row.Slippage)}</strong></div>
          ${row["Option Type"] || row["Strike Price"] ? `<div><span>Options</span><strong>${escapeHtml(row["Option Action"])} ${escapeHtml(row["Strike Price"])} ${escapeHtml(row["Option Type"])} (Spot ${escapeHtml(row["Spot Price"] || "—")})</strong></div>` : ""}
          ${row["Lot Size"] ? `<div><span>Lots &amp; Points</span><strong>${escapeHtml(row["No. of Lots"] || 1)} × ${escapeHtml(row["Lot Size"])} · ${escapeHtml(row["Option Points"])} pts</strong></div>` : ""}
          <div><span>Exit Reason</span><strong>${escapeHtml(row["Exit Reason"])}</strong></div>
          <div><span>Rules Followed</span><strong style="color:${t.rulesFollowed === false ? "#ef4444" : "#10b981"}">${escapeHtml(row["Rules Followed"])}${row["Rule Break Reason"] ? ` (${escapeHtml(row["Rule Break Reason"])})` : ""}</strong></div>
        </div>

        <div class="psych-grid">
          <div class="psych-box">
            <div class="psych-title">Before Entry ${row["Before Emotions"] ? `(${escapeHtml(row["Before Emotions"])})` : ""}</div>
            <p>${escapeHtml(row["Before Mindset"] || "—")}</p>
          </div>
          <div class="psych-box">
            <div class="psych-title">During Trade ${row["During Emotions"] ? `(${escapeHtml(row["During Emotions"])})` : ""}</div>
            <p>${escapeHtml(row["During Mindset"] || "—")}</p>
          </div>
          <div class="psych-box">
            <div class="psych-title">After Exit ${row["After Emotions"] ? `(${escapeHtml(row["After Emotions"])})` : ""}</div>
            <p>${escapeHtml(row["After Mindset"] || "—")}</p>
          </div>
        </div>

        ${row["Mistakes Tagged"] || row["Rule Checklist"] || row["Reflection Notes"] ? `
        <div class="extra-box">
          ${row["Mistakes Tagged"] ? `<div><strong>Mistakes:</strong> ${escapeHtml(row["Mistakes Tagged"])}</div>` : ""}
          ${row["Rule Checklist"] ? `<div><strong>Checklist:</strong> ${escapeHtml(row["Rule Checklist"])}</div>` : ""}
          ${row["Reflection Notes"] ? `<div><strong>Notes:</strong> ${escapeHtml(row["Reflection Notes"])}</div>` : ""}
        </div>` : ""}

        ${includeScreenshotsInPdf && screenshots.length > 0 ? `
        <div class="shots-row">
          ${screenshots
            .slice(0, 4)
            .map(
              (s: any) =>
                `<div class="shot"><img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.stage || "Chart")}" /><span>${escapeHtml(s.stage || "CHART")}</span></div>`
            )
            .join("")}
        </div>` : ""}
      </div>`;
    })
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Trading OS — Complete Journal Archive (${escapeHtml(summary.firstDate)} to ${escapeHtml(summary.lastDate)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 24px; background: #fff; font-size: 11px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 20px; }
    .sub { color: #475569; font-size: 11px; margin-top: 3px; }
    .kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 18px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
    .kpi span { display: block; font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi strong { font-size: 13px; font-weight: 800; }
    .trade-card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; margin-bottom: 12px; page-break-inside: avoid; break-inside: avoid; }
    .trade-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 8px; gap: 8px; }
    .trade-num { font-family: monospace; color: #64748b; margin-right: 6px; }
    .instrument { font-size: 13px; margin-right: 6px; }
    .pill { display: inline-block; padding: 1px 6px; border-radius: 99px; font-size: 9px; background: #f1f5f9; border: 1px solid #cbd5e1; margin-right: 4px; }
    .pill.accent { background: #eef2ff; border-color: #c7d2fe; color: #4338ca; }
    .outcome { font-weight: 800; font-size: 12px; font-family: monospace; }
    .sub-meta { font-size: 10px; color: #64748b; font-family: monospace; }
    .grid-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 12px; margin-bottom: 8px; }
    .grid-metrics div span { display: block; font-size: 9px; color: #64748b; text-transform: uppercase; }
    .grid-metrics div strong { font-size: 10.5px; color: #0f172a; }
    .psych-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
    .psych-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 8px; }
    .psych-title { font-size: 9.5px; font-weight: 700; color: #334155; margin-bottom: 3px; }
    .psych-box p { margin: 0; font-size: 10px; color: #334155; white-space: pre-wrap; }
    .extra-box { margin-top: 8px; padding: 6px 8px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; font-size: 10px; space-y: 2px; }
    .shots-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 8px; }
    .shot { border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; text-align: center; background: #0f172a; color: #fff; }
    .shot img { width: 100%; max-height: 160px; object-fit: contain; display: block; }
    .shot span { display: block; font-size: 9px; padding: 2px; font-family: monospace; }
    .no-print { margin-bottom: 14px; padding: 10px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; }
    @media print { .no-print { display: none !important; } body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="no-print">
    <span><strong>PDF Print Preview Ready</strong> — Choose &ldquo;Save as PDF&rdquo; in the print dialog.</span>
    <button onclick="window.print()" style="padding:6px 14px;background:#2563eb;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">Save as PDF / Print</button>
  </div>

  <div class="header">
    <div>
      <h1>Trading OS — Full Trade Journal Dossier</h1>
      <div class="sub">Scope: ${escapeHtml(scopeLabel)} · Period: ${escapeHtml(summary.firstDate)} to ${escapeHtml(summary.lastDate)} · Exported ${escapeHtml(new Date().toLocaleString())}</div>
    </div>
    <div style="font-family:monospace;font-size:11px;color:#475569;">${summary.total} Trades Recorded</div>
  </div>

  <div class="kpis">
    <div class="kpi"><span>Trades</span><strong>${summary.total} (${summary.wins}W / ${summary.losses}L)</strong></div>
    <div class="kpi"><span>Win Rate</span><strong>${summary.winRate}%</strong></div>
    <div class="kpi"><span>Net PnL (INR)</span><strong style="color:${summary.netPnLInr >= 0 ? "#10b981" : "#ef4444"}">${summary.netPnLInr >= 0 ? "+" : ""}₹${summary.netPnLInr.toLocaleString("en-IN")}</strong></div>
    <div class="kpi"><span>Profit Factor</span><strong>${summary.profitFactor >= 999 ? "∞" : summary.profitFactor}</strong></div>
    <div class="kpi"><span>Avg R-Multiple</span><strong>${summary.avgRR}R</strong></div>
    <div class="kpi"><span>Rules Followed</span><strong>${summary.ruleFollowRate}%</strong></div>
  </div>

  ${cardsHtml}

  <script>setTimeout(() => { window.print(); }, 350);</script>
</body>
</html>`;

  const printWin = window.open("", "_blank");
  if (!printWin) {
    alert("Pop-up blocked! Please allow pop-ups for this site to generate the printable PDF report.");
    return;
  }
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
}
