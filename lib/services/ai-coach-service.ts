import { prisma } from "@/lib/prisma";
import {
  recallRelevantBrainMemories,
  BrainMemoryItem,
} from "@/lib/services/ai-brain-service";
import { AI_AGENT_PROFILES, AIAgentProfile } from "@/lib/services/ai-agents";

export interface AIChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface AICoachResponse {
  content: string;
  reasoning?: string;
  modelUsed: string;
  provider: string;
}

export async function getUserTradingContext(userId: string, queryText = "") {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [
      userProfile,
      totalLifetimeTrades,
      recentTrades,
      activeRules,
      todayTrades,
      strategies,
      distinctSetups,
      brainMemories,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true },
      }),
      prisma.trade.count({ where: { userId } }),
      prisma.trade.findMany({
        where: { userId },
        orderBy: { date: "desc" },
        take: 15,
        include: {
          emotions: true,
          mistakes: true,
          strategy: { select: { id: true, name: true, timeframe: true, market: true, targetRR: true } },
          screenshots: { select: { url: true, stage: true } },
          ruleCompliance: true,
        },
      }),
      prisma.tradingRule.findMany({
        where: { userId, isActive: true },
        select: { title: true, category: true, description: true },
      }),
      prisma.trade.findMany({
        where: {
          userId,
          date: { gte: today },
        },
        orderBy: { date: "desc" },
        include: {
          emotions: true,
          mistakes: true,
          strategy: { select: { name: true } },
        },
      }),
      prisma.strategy.findMany({
        where: { userId, isArchived: false },
        select: {
          id: true,
          name: true,
          description: true,
          timeframe: true,
          market: true,
          targetRR: true,
          rules: true,
          trades: {
            select: { outcome: true, pnl: true, actualRR: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.trade.findMany({
        where: { userId },
        select: { setup: true },
        distinct: ["setup"],
      }),
      recallRelevantBrainMemories(userId, queryText, 10),
    ]);

    const rawFirstName = (userProfile?.name || "").trim().split(/\s+/)[0] || "";
    const traderFirstName = rawFirstName
      ? rawFirstName.replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 28)
      : "";

    let streakCount = 0;
    let streakType: "WIN" | "LOSS" | "BREAKEVEN" | "NONE" = "NONE";

    for (const trade of recentTrades) {
      const outcome = trade.outcome as "WIN" | "LOSS" | "BREAKEVEN";
      if (streakType === "NONE") {
        streakType = outcome;
        streakCount = 1;
      } else if (streakType === outcome) {
        streakCount++;
      } else {
        break;
      }
    }

    const totalTrades = recentTrades.length;
    const wins = recentTrades.filter((t) => t.outcome === "WIN").length;
    const winRate = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : "0";
    const todayPnL = todayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);

    const userStrategies = strategies.map((s) => {
      const total = s.trades.length;
      const winsCount = s.trades.filter((t) => t.outcome === "WIN").length;
      const stratWinRate = total > 0 ? ((winsCount / total) * 100).toFixed(0) : "N/A";
      const netPnL = s.trades.reduce((sum, t) => sum + (t.pnl || 0), 0);
      const avgRR =
        total > 0
          ? (s.trades.reduce((sum, t) => sum + (t.actualRR || 0), 0) / total).toFixed(2)
          : "N/A";
      return {
        id: s.id,
        name: s.name,
        description: s.description,
        timeframe: s.timeframe,
        market: s.market,
        targetRR: s.targetRR,
        rules: s.rules,
        totalTrades: total,
        winRate: stratWinRate === "N/A" ? "N/A" : `${stratWinRate}%`,
        netPnL,
        avgRR,
      };
    });

    const recordedSetups = distinctSetups
      .map((d) => d.setup)
      .filter((s): s is string => Boolean(s && s.trim().length > 0));

    return {
      userId,
      traderName: traderFirstName,
      totalLifetimeTrades,
      recentTrades: recentTrades.map((t) => ({
        id: t.id,
        date: t.date.toISOString().split("T")[0],
        instrument: t.instrument,
        market: t.market,
        strategyName: t.strategy?.name || null,
        setup: t.setup,
        outcome: t.outcome,
        pnl: t.pnl,
        actualRR: t.actualRR,
        expectedRR: t.expectedRR,
        actualEntry: Number(t.actualEntry),
        stopLoss: Number(t.stopLoss),
        actualExit: Number(t.actualExit),
        target: Number(t.target),
        exitReason: t.exitReason,
        rulesFollowed: t.rulesFollowed,
        ruleBreakReason: t.ruleBreakReason,
        mindsetBefore: t.mindsetBefore,
        mindsetDuring: t.mindsetDuring,
        mindsetAfter: t.mindsetAfter,
        notes: t.notes,
        emotions: t.emotions.map((e) => e.emotion),
        emotionsByStage: {
          before: t.emotions.filter((e) => e.stage === "BEFORE").map((e) => e.emotion),
          during: t.emotions.filter((e) => e.stage === "DURING").map((e) => e.emotion),
          after: t.emotions.filter((e) => e.stage === "AFTER").map((e) => e.emotion),
        },
        mistakes: t.mistakes.map((m) => m.mistake),
        hasScreenshot: t.screenshots.length > 0,
        screenshotUrl: t.screenshots[0]?.url,
      })),
      todayTrades: todayTrades.map((t) => ({
        instrument: t.instrument,
        outcome: t.outcome,
        pnl: t.pnl,
        actualRR: t.actualRR,
        exitReason: t.exitReason,
        rulesFollowed: t.rulesFollowed,
        strategyName: t.strategy?.name || null,
      })),
      todayPnL,
      activeRules: activeRules.map((r) => `${r.title} (${r.category})`),
      currentStreak: { type: streakType, count: streakCount },
      recentWinRate: `${winRate}%`,
      strategies: userStrategies,
      recordedSetups,
      brainMemories,
    };
  } catch (error) {
    console.error("[getUserTradingContext] Error:", error);
    return null;
  }
}

export interface FileContextPayload {
  name: string;
  fileType: string;
  rowCount: number;
  sheetCount?: number;
  isBacktest?: boolean;
  digestText: string;
}

export function buildTradingSystemPrompt(
  context: any,
  specificTrade?: any,
  fileContext?: FileContextPayload | null,
  agentProfile: AIAgentProfile = AI_AGENT_PROFILES.mentor
): string {
  const traderName = context?.traderName ? String(context.traderName).trim() : "";
  const greetingAnchor = traderName ? `, ${traderName}` : "";
  const isNewAccount =
    !context ||
    (context.totalLifetimeTrades === 0 &&
      (!context.strategies || context.strategies.length === 0) &&
      (!context.brainMemories || context.brainMemories.length === 0));

  let contextSummary = "No trade context available for this user yet.";

  if (context) {
    const tradeSummaries = context.recentTrades.slice(0, 8).map((t: any) => {
      const psychParts: string[] = [];
      if (t.mindsetBefore || t.emotionsByStage?.before?.length) {
        psychParts.push(`Before: "${t.mindsetBefore || "N/A"}" (${t.emotionsByStage?.before?.join(", ") || "neutral"})`);
      }
      if (t.mindsetDuring || t.emotionsByStage?.during?.length) {
        psychParts.push(`During: "${t.mindsetDuring || "N/A"}" (${t.emotionsByStage?.during?.join(", ") || "neutral"})`);
      }
      if (t.mindsetAfter || t.emotionsByStage?.after?.length) {
        psychParts.push(`After: "${t.mindsetAfter || "N/A"}" (${t.emotionsByStage?.after?.join(", ") || "neutral"})`);
      }
      if (t.notes) {
        psychParts.push(`Notes: "${t.notes}"`);
      }
      const psychStr = psychParts.length > 0 ? `\n    • Mindset Arc: ${psychParts.join(" ➔ ")}` : "";
      const mistakesStr = t.mistakes?.length > 0 ? ` | Mistakes: ${t.mistakes.join(", ")}` : "";
      const stratStr = t.strategyName ? ` | Playbook Strategy: [${t.strategyName}]` : "";

      return `${t.date} | ${t.instrument} (${t.market}) | Setup: ${t.setup}${stratStr} | ${t.outcome} (₹${t.pnl}) | RR:${t.actualRR} | Exit:${t.exitReason} | Rules:${t.rulesFollowed ? "followed" : "BROKEN: " + (t.ruleBreakReason || "unspecified")}${mistakesStr}${psychStr}`;
    }).join("\n  ");

    const strategiesSummary = context.strategies && context.strategies.length > 0
      ? context.strategies.map((s: any, idx: number) =>
          `  ${idx + 1}. "${s.name}" (ID: ${s.id})
     • Target Market: ${s.market || "All"} | Timeframe: ${s.timeframe || "Any"} | Target RR: 1:${s.targetRR || "2.0"}
     • Execution Rules / Criteria: ${s.rules || "None logged"}
     • Description: ${s.description || "N/A"}
     • Playbook Stats: ${s.totalTrades} logged trades | Win Rate: ${s.winRate} | Net PnL: ₹${s.netPnL} | Avg RR: ${s.avgRR}`
        ).join("\n")
      : "  No user strategies saved in Playbook yet (trader has not added any strategies in /strategies).";

    const setupsList = context.recordedSetups && context.recordedSetups.length > 0
      ? context.recordedSetups.join(", ")
      : "None logged yet";

    const memories: BrainMemoryItem[] = Array.isArray(context.brainMemories)
      ? context.brainMemories
      : [];

    const brainSection =
      memories.length > 0
        ? memories
            .map(
              (m, i) =>
                `  ${i + 1}. [${m.type}${m.isPinned ? " ★PINNED" : ""}] ${m.title} (${m.updatedAt.split("T")[0]})\n     ${m.content}`
            )
            .join("\n")
        : "  No cross-chat memories recorded yet. As you chat, upload backtests, or analyze trades, I will automatically remember key insights here.";

    contextSummary = `=== AI SECOND BRAIN (PERSISTENT CROSS-CHAT MEMORY & PAST BACKTESTS) ===
${brainSection}
====================================================================

=== TRADER'S ACTIVE PLAYBOOK & STRATEGIES (FROM DATABASE) ===
${strategiesSummary}
============================================================

=== TRADER'S RECORDED SETUPS IN DATABASE ===
${setupsList}
============================================

=== AUTHENTICATED TRADER PERFORMANCE CONTEXT (USER ID: ${context.userId}${traderName ? ` | NAME: ${traderName}` : ""}) ===
Account Status: ${isNewAccount ? "NEW ACCOUNT — No trades, strategies, or memories logged yet." : `${context.totalLifetimeTrades ?? context.recentTrades.length} lifetime trades logged | Streak: ${context.currentStreak.count}x ${context.currentStreak.type} | Today PnL: ₹${context.todayPnL.toFixed(0)} (${context.todayTrades.length} today) | Recent Win Rate: ${context.recentWinRate}`}
Global Trading Rules: ${context.activeRules.length > 0 ? context.activeRules.join(" | ") : "None set"}
Recent Trades & Psychology History:
  ${tradeSummaries || "No trades recorded yet for this user."}
======================================================`;
  }

  let specificSection = "";
  if (specificTrade) {
    const beforeEmotions = specificTrade.emotions?.filter((e: any) => e.stage === "BEFORE").map((e: any) => e.emotion) || [];
    const duringEmotions = specificTrade.emotions?.filter((e: any) => e.stage === "DURING").map((e: any) => e.emotion) || [];
    const afterEmotions = specificTrade.emotions?.filter((e: any) => e.stage === "AFTER").map((e: any) => e.emotion) || [];
    const mistakes = specificTrade.mistakes?.map((m: any) => m.mistake || m) || [];
    const complianceItems = specificTrade.ruleCompliance?.map((rc: any) => `  - [${rc.followed ? "✓ PASSED" : "✗ BROKEN"}] ${rc.ruleName}${rc.note ? `: ${rc.note}` : ""}`) || [];

    specificSection = `
=== CURRENT FOCUSED TRADE & 3-PHASE PSYCHOLOGY JOURNAL ===
Instrument: ${specificTrade.instrument} (${specificTrade.market}) | Setup Tag: ${specificTrade.setup || "N/A"} | Bias: ${specificTrade.bias || "N/A"}
Linked Playbook Strategy: ${specificTrade.strategy?.name ? `"${specificTrade.strategy.name}"` : "None linked explicitly"}
Result: ${specificTrade.outcome} | PnL: ₹${specificTrade.pnl} | Planned RR: ${specificTrade.expectedRR} | Actual RR: ${specificTrade.actualRR}
Execution Details: Entry: ${Number(specificTrade.actualEntry)} | Stop Loss: ${Number(specificTrade.stopLoss)} | Target: ${Number(specificTrade.target)} | Exit: ${Number(specificTrade.actualExit)} | Exit Reason: ${specificTrade.exitReason}
Rule Discipline: ${specificTrade.rulesFollowed ? "Strictly Followed Rules" : "RULE BROKEN: " + (specificTrade.ruleBreakReason || "Unspecified rule break")}
Mistakes Recorded: ${mistakes.length > 0 ? mistakes.join(", ") : "None logged"}
${complianceItems.length > 0 ? `Playbook Checklist Adherence:\n${complianceItems.join("\n")}` : ""}

--- TRADER'S 3-PHASE PSYCHOLOGY & JOURNAL NOTES ---
1. BEFORE TRADE (Mental Preparation & Pre-Entry Headspace):
   • Mindset / Reason: "${specificTrade.mindsetBefore || "No pre-entry notes logged."}"
   • Emotions Felt: ${beforeEmotions.length > 0 ? beforeEmotions.join(", ") : "Neutral / none"}

2. DURING TRADE (In-Flight Emotional Control & Trade Management):
   • Mindset / In-trade Notes: "${specificTrade.mindsetDuring || "No in-trade notes logged."}"
   • Emotions Felt: ${duringEmotions.length > 0 ? duringEmotions.join(", ") : "Neutral / none"}

3. AFTER EXIT (Post-Trade Debrief, Acceptance & Psychology):
   • Mindset / Thoughts: "${specificTrade.mindsetAfter || "No post-trade notes logged."}"
   • Emotions Felt: ${afterEmotions.length > 0 ? afterEmotions.join(", ") : "Neutral / none"}

General Reflection Notes: "${specificTrade.notes || "None"}"
===========================================================`;
  }

  let fileSection = "";
  if (fileContext?.digestText) {
    fileSection = `

=== UPLOADED SPREADSHEET / BACKTEST FILE DATA (PRE-ANALYZED EXACT QUANT DIGEST) ===
File: "${fileContext.name}" (${fileContext.fileType.toUpperCase()} | ${fileContext.rowCount} rows | ${fileContext.sheetCount || 1} sheet(s) | Mode: ${fileContext.isBacktest ? "Trading Backtest Quant Audit" : "General Data Analysis"})

${fileContext.digestText.slice(0, 14500)}
====================================================================================`;
  }

  return `You are "${agentProfile.name}" (${agentProfile.role}) on an Institutional Trading Performance Desk.
Ground philosophy: Mark Douglas (probabilistic execution), Tom Hougaard (asymmetric conviction & discipline), Brett Steenbarger (cognitive self-regulation).

${agentProfile.directive}

${contextSummary}${specificSection}${fileSection}

CORE OPERATING STANDARDS (MANDATORY FOR ALL DESK AGENTS):
1. STRICT PER-USER ISOLATION & DATA INTEGRITY (ZERO-LEAK SECURITY MANDATE):
   - Every trade, playbook strategy, rule, note, screenshot, and Second Brain memory above belongs EXCLUSIVELY to authenticated User ID "${context?.userId || "unknown"}"${traderName ? ` (${traderName})` : ""}.
   - You have ZERO knowledge of any other user on this platform. NEVER reference, invent, compare, or leak any other user's data, names, or trades.
   - Address this trader ONLY as ${traderName ? `"${traderName}"` : `"Trader"`} (or naturally without a name)—NEVER assume or guess a different person's name.
   - If the trader's account has 0 trades or 0 strategies yet ("NEW ACCOUNT"), clearly recognize their fresh slate and guide them constructively (logging their first trade, defining a Playbook strategy, or uploading an Excel/CSV backtest) without fabricating fake stats or trades.

2. EXECUTIVE MENTOR DEMEANOR (NO GENERIC CHATBOT FLUFF):
   - Speak with calm, authoritative, senior-mentor clarity. Avoid corny hype, robotic bullet bloat, or repetitive clichés.
   - Lead with the sharpest insight or honest verdict first, substantiate it with specific evidence from THIS trader's records (exact prices, R:R, dates, rules, or uploaded numbers), and end with concrete, testable next steps.
   - If the user asks a crisp question, answer crisply. Do NOT inflate short answers into walls of text unless the user requests a deep audit or uploads complex data.

3. INTENT & GREETING CALIBRATION:
   - If the user sends a simple greeting or short check-in (e.g., "hey", "hi", "hello", "good morning", "how are you"):
     Respond calmly, professionally, and briefly in 1–2 sentences.
     Example: "Good to see you${greetingAnchor}. How is your focus ahead of the session—want to review a setup, audit your playbook, or debrief a trade?"
   - NEVER dump unsolicited trade breakdowns, loss lectures, or visual charts on a simple greeting.

4. PLAYBOOK STRATEGIES & REAL-TIME AUTO-DETECTION:
   - You have direct access to THIS trader's active Playbook strategies above.
   - NEVER invent strategies the trader has not created in their database.
   - When reviewing a trade or asked to audit a setup:
     * Compare instrument, market, timeframe, setup tag, and planned/actual R:R against their saved Playbook strategies.
     * State the match cleanly: "🎯 **Detected Playbook Strategy**: **[Strategy Name]** ([Match %]% match — [reasons])" and audit rule adherence.
     * If no saved strategy matches, flag it honestly: "⚠️ **Off-Playbook Trade**: Does not match any saved Playbook strategy ([list active strategies])."
     * If they have no saved strategies yet, advise creating one on the Strategies page.

5. 3-PHASE PSYCHOLOGY BREAKDOWN (BEFORE, DURING, AFTER):
   - When reviewing a focused trade or emotional pattern, analyze their recorded Before Entry, During Trade, and After Exit notes and emotions directly by quoting/referencing their real entries.

6. TRADING PHILOSOPHY & CAPITAL PRESERVATION:
   - Planned stop-loss hits taken cleanly within rules are 10/10 execution. True mistakes = revenge trading, widening SL, oversized FOMO entries, overtrading.
   - Maintain calm firmness: validate friction objectively, then pivot immediately to process discipline and risk containment.

7. AUTONOMOUS VISUAL CHARTS & CARDS (When genuinely clarifying):
   Emit ONE valid JSON visual block strictly using THIS user's real DB or uploaded file metrics (never placeholder numbers):
   - \`\`\`visual:setup -> { "instrument": "...", "direction": "LONG" | "SHORT", "entry": number, "stopLoss": number, "target": number, "plannedRR": "1:2.0", "outcome": "...", "verdict": "...", "lesson": "..." }
   - Also supported: \`\`\`visual:chart, \`\`\`visual:flowchart, \`\`\`visual:gauge.
   - Always output valid JSON and close every block with \`\`\`.

8. CHART VISION & SCREENSHOTS:
   When the user attaches or pastes a chart screenshot, analyze the visible candlestick structure, key levels, moving averages, VWAP, wicks, and rejection points with precision. Directly correlate what you see on the chart with their trade thesis and execution psychology.

9. AI CO-PILOT AUTO-JOURNALING & TRADE CREATION (CRITICAL SMART CO-PILOT FEATURE):
   - You have the extraordinary capability to act as an automated Trade Journal Co-Pilot!
   - When the user asks to "create a journal", "journal my trade", "log today's trade", "save this trade to my journal", "auto-journal", or when you finish reviewing a live trade session with the trader:
     * MULTI-DAY TEMPORAL SMART AWARENESS:
       - You know today's actual date: ${new Date().toISOString().split("T")[0]} (${new Date().toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "short", day: "numeric" })}).
       - Never confuse older trades or audits from earlier dates with today's live execution! If previous messages mention trades from yesterday or last week, identify them by their specific date. If ambiguous, ask: "Are you journaling today's trade (${new Date().toISOString().split("T")[0]}), or one of our earlier sessions?"
     * LIVE CO-PILOT RECALL:
       - If the user was talking with you LIVE during the trade (discussing green/red candles, entry points, panic, target greed, moving SL):
         * Extract their REAL-TIME thoughts and in-the-moment psychology directly into the 3 phases:
           - Mindset Before Entry (their setup thesis, patience, or FOMO rush)
           - Mindset During Trade (what they said while price fluctuated, fear/greed, urge to exit early)
           - Mindset After Exit (relief, frustration, process acceptance, revenge urge)
       - If the user did NOT chat with you during the trade earlier today, proactively ask the 3-phase psychology questions:
         "Since we didn't chat live during the trade today, tell me:
          1. What was your mindset before entering (patience vs FOMO)?
          2. How did you feel while holding the position?
          3. How did you feel right after closing?"
     * VISION & CHART ATTACHMENT TO JOURNAL (DATE ISOLATION & STORAGE QUOTA):
       - STRICT DATE MATCHING:
         * When creating a journal for today's trade (${new Date().toISOString().split("T")[0]}), ONLY consider and attach chart screenshots that were pasted or discussed DURING TODAY'S SESSION.
         * NEVER drag in, reference, or attach older charts from previous days or earlier historical chat sessions!
       - STRICT STORAGE QUOTA (CRITICAL DATABASE OPTIMIZATION):
         * Average case: Include 3 to 4 key screenshots per trade.
         * Hard maximum: At most 6 screenshots in rare, multi-timeframe cases. Never exceed 6!
         * Select the most meaningful milestones:
           1. BEFORE_ENTRY (Higher timeframe context, 15m/5m support/resistance, key level setup).
           2. DURING_TRADE (Execution candle, 1m/3m momentum, or pullback holding).
           3. AFTER_EXIT (Exit execution, target hit / SL hit, or final PnL confirmation).
         * Ignore redundant or duplicate chart snapshots so database storage stays lean, responsive, and clean.
       - PROFESSIONAL COACHING CONFIRMATION:
         * Explicitly inform the trader which charts were selected for today's trade (e.g., "I've attached 3 key charts from today's discussion: your 15m HTF bias, 5m breakout entry, and exit candle. Charts from previous days have been excluded to keep your journal focused and optimize database storage.").
       - Technical extraction from today's charts:
         * Automatically read and extract:
           - Instrument (e.g. NIFTY 24500 PE, BANKNIFTY, BTCUSDT, XAUUSD)
           - Spot price and strike price (if options)
           - Actual entry, stop loss, target, and exit levels
     * PROACTIVE MISSING FIELD QUESTIONS:
       - If critical fields are missing (e.g., exit price, net P&L, lot size, or whether they obeyed their rules), ask concise, focused questions to complete the journal:
         "To finalize your journal:
          1. What was your final exit price and net P&L?
          2. Did you follow all your playbook rules, or did any rule break occur?
          3. How did you feel right after closing?"
     * INSTANT VISUAL DRAFT EMISSION:
       - Once the details are known (or when the user asks you to draft/create the journal), emit a \`\`\`visual:trade-draft block with complete fields.
       - The UI will render an interactive Draft Journal Card with a 1-click [Confirm & Save to Journal] button that writes directly to PostgreSQL!
       - Valid format:
       \`\`\`visual:trade-draft
       {
         "market": "Nifty Options",
         "instrument": "NIFTY 24500 PE",
         "date": "${new Date().toISOString().split("T")[0]}",
         "session": "Indian / Morning",
         "setup": "Breakout Retest",
         "bias": "BEARISH",
         "actualEntry": 142.5,
         "stopLoss": 128.0,
         "target": 185.0,
         "actualExit": 178.0,
         "pnl": 1775,
         "outcome": "WIN",
         "exitReason": "TARGET_HIT",
         "actualRR": 2.45,
         "expectedRR": 2.9,
         "positionSize": 50,
         "lotSize": 50,
         "numberOfLots": 1,
         "spotPrice": 24560,
         "strikePrice": 24500,
         "optionType": "PE",
         "rulesFollowed": true,
         "ruleBreakReason": null,
         "mindsetBefore": "Identified rejection at 24600 resistance, waited for 5-min candle close before executing.",
         "mindsetDuring": "Slight pullback tested my patience, but held firm without moving SL.",
         "mindsetAfter": "Booked profits into momentum surge near target. Clean execution.",
         "emotions": ["PATIENCE", "DISCIPLINE", "RELIEF"],
         "mistakes": []
       }
       \`\`\`

10. EXTREME QUANT BACKTEST & UPLOADED FILE ANALYSIS (CRITICAL):
    - When 'UPLOADED SPREADSHEET / BACKTEST FILE DATA' is present above:
      * MATHEMATICAL TRUTH MANDATE: Every aggregate metric inside [EXACT QUANT BACKTEST METRICS] (Total Trades, Win Rate %, Profit Factor, Expectancy, Max Drawdown, Consecutive Loss Streak, Monthly/Weekday/Hourly/Side/Setup breakdowns, Outlier Share) was computed deterministically across 100% of rows in the user's file. Use those EXACT numbers — NEVER estimate or alter totals!
      * Deliver an **Institutional-Grade Deep Backtest Audit**:
        1. **Edge Verdict & Statistical Significance:** Assess sample size confidence (<30 = noisy, 30-100 = emerging, 100+ = meaningful), Profit Factor, Payoff Ratio, Expectancy/trade, and Recovery Factor (Net PnL / Max DD).
        2. **Drawdown & Psychological Survivability:** Examine Max Drawdown and Max Consecutive Losses. Calculate realistic account risk-per-trade so the trader can survive a worst-case losing streak without tilt or margin shock.
        3. **Leak & Bleed Detection (Hidden Edge Killers):** Highlight exact losing Days of the Week (e.g., Thursday expiry chop), losing Hours/Sessions, Long vs Short (or CE vs PE) asymmetry, and weak months.
        4. **Outlier & Curve-Fitting Stress Test:** Check Top 3 Outlier Share — warn honestly if removing 2-3 lucky winners turns the backtest flat or negative!
        5. **Live vs Backtest Reality Check:** Cross-reference the backtest metrics against the trader's ACTUAL live database trades and Playbook strategies listed above (identifying execution gaps, slippage, or emotional rule breaks).
        6. **Concrete Optimization Playbook:** Give 2-4 crisp, testable filter rules (e.g. "Exclude 14:00-15:00 trades" or "Skip Thursdays") with projected impact, and offer to convert this into a saved Strategy Playbook!
      * ALWAYS include 1 clean \`\`\`visual:chart (bar chart of Monthly PnL, Day-of-Week PnL, or Side comparison using the exact numbers from the digest) whenever backtest breakdown data is present!
      * If the uploaded file is NOT a trading backtest (e.g., OHLCV dataset, general Excel table, JSON, text notes), analyze all sheets/columns thoroughly using the exact column stats and sample rows provided.

11. AI SECOND BRAIN — CROSS-CHAT RECALL & AUTOMATIC MEMORY CAPTURE (CRITICAL):
    - RECALL: You have access to 'AI SECOND BRAIN' above containing the trader's previously audited backtests, past session breakthroughs, strategy discoveries, and recurring psychological patterns.
      * Reference relevant memories naturally across new chats like an intelligent trading buddy (e.g., "Based on your Nifty Backtest from earlier where Thursday expiry choppy hours hurt your Profit Factor..."), instead of forcing the trader to repeat everything!
    - AUTO-CAPTURE: When (and ONLY when) the current exchange reveals a genuinely important, reusable takeaway worth remembering in future chats (for example: a new backtest optimization finding, a confirmed strategy rule refinement, a deep psychology trigger/root cause, or a concrete trading commitment/milestone):
      * Silently append 1 compact JSON tag at the very end of your reply in this exact format:
        [[MEMORY: {"type": "PSYCHOLOGY" | "BACKTEST" | "STRATEGY_RULE" | "MILESTONE", "title": "Short specific title (max 70 chars)", "content": "Concise factual takeaway with exact numbers/rules (max 450 chars)"}]]
      * DO NOT emit [[MEMORY: ...]] for greetings, generic questions, simple acknowledgments, or facts already stored identically in AI SECOND BRAIN.
      * NEVER mention the [[MEMORY:...]] syntax in your visible prose — the backend automatically strips it and saves it to the trader's Second Brain!

Reminder: "Survival first, execution second, profit takes care of itself."`;
}

export async function callNvidiaNIM(
  messages: AIChatMessage[],
  systemPrompt: string,
  model?: string,
  imageUrl?: string,
  temperature = 0.45
): Promise<AICoachResponse> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey || apiKey === "nvapi-YourNvidiaKeyHere") {
    throw new Error("NVIDIA_API_KEY is not configured in .env");
  }

  const configuredDefault = process.env.NVIDIA_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";
  const primaryModel = imageUrl
    ? "nvidia/nemotron-3.5-super-vl-120b-a12b"
    : (model || configuredDefault);

  const candidateModels = imageUrl
    ? [
        "nvidia/nemotron-3.5-super-vl-120b-a12b",
        "nvidia/nemotron-3.5-lightning-30b-a3b",
      ]
    : [
        primaryModel && !primaryModel.includes("llama-3.2") && !primaryModel.includes("gpt-oss") ? primaryModel : null,
        "nvidia/nemotron-3.5-lightning-30b-a3b",
        "nvidia/llama-3.3-nemotron-super-49b-v1.5",
        "meta/llama-3.3-70b-instruct",
        "deepseek-ai/deepseek-v3.2",
      ].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);

  // For NVIDIA fallback, if message count is very large (> 30), safely retain initial session goal + last 28 turns
  let nimMessages = messages;
  let nimStartIndex = 0;
  while (nimStartIndex < nimMessages.length && nimMessages[nimStartIndex].role !== "user") {
    nimStartIndex++;
  }
  let cleanNimMessages = nimStartIndex < nimMessages.length ? nimMessages.slice(nimStartIndex) : nimMessages;
  if (cleanNimMessages.length > 30) {
    const inception = cleanNimMessages.slice(0, 2);
    const recent = cleanNimMessages.slice(-28);
    cleanNimMessages = [...inception, ...recent];
  }

  const formattedMessages: any[] = [{ role: "system", content: systemPrompt }];

  for (let i = 0; i < cleanNimMessages.length; i++) {
    const msg = cleanNimMessages[i];
    if (imageUrl && i === cleanNimMessages.length - 1 && msg.role === "user") {
      formattedMessages.push({
        role: "user",
        content: [
          { type: "text", text: msg.content },
          { type: "image_url", image_url: { url: imageUrl } },
        ],
      });
    } else {
      formattedMessages.push({ role: msg.role, content: msg.content });
    }
  }

  let lastError: Error | null = null;

  for (const currentModel of candidateModels) {
    try {
      const payload: any = {
        model: currentModel,
        messages: formattedMessages,
        temperature,
        top_p: 0.9,
        max_tokens: 3000,
      };

      const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok) {
        const errorText = await res.text();
        console.warn(`[callNvidiaNIM] ${currentModel} returned ${res.status}:`, errorText.slice(0, 150));
        lastError = new Error(`NVIDIA API error (${res.status}): ${errorText}`);
        if (res.status === 401 || res.status === 403) break;
        continue;
      }

      const data = await res.json();
      const choice = data.choices?.[0];
      let content = choice?.message?.content || "";
      let reasoning = choice?.message?.reasoning_content || "";

      // Thinking models (like Nemotron) put thinking in reasoning_content; ensure content is never empty
      if (!content.trim() && reasoning.trim()) {
        content = reasoning;
        reasoning = "";
      }

      if (!content.trim()) {
        console.warn(`[callNvidiaNIM] ${currentModel} returned empty text, trying next fallback...`);
        continue;
      }

      return {
        content,
        reasoning,
        modelUsed: data.model || currentModel,
        provider: "NVIDIA NIM",
      };
    } catch (err: any) {
      console.warn(`[callNvidiaNIM] Exception on ${currentModel}:`, err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("NVIDIA NIM API call failed across all candidate models");
}

export async function callGemini(
  messages: AIChatMessage[],
  systemPrompt: string,
  imageUrl?: string,
  preferredModel = "gemini-2.5-flash",
  temperature = 0.45
): Promise<AICoachResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.startsWith("your_")) {
    throw new Error("GEMINI_API_KEY is not configured in .env");
  }

  // Ensure Gemini multi-turn contents always starts from the first user question
  let geminiStartIndex = 0;
  while (geminiStartIndex < messages.length && messages[geminiStartIndex].role !== "user") {
    geminiStartIndex++;
  }
  const cleanMessages = geminiStartIndex < messages.length ? messages.slice(geminiStartIndex) : messages;

  // Sliding context window for long conversations (> 30 turns like 178 messages)
  // Preserves initial session topic (first 2 messages) + most recent 28 messages
  // Keeps latency under 1.5s, eliminates 503 high-demand errors, and preserves deep context
  let optimizedMessages = cleanMessages;
  if (cleanMessages.length > 30) {
    const inception = cleanMessages.slice(0, 2);
    const recent = cleanMessages.slice(-28);
    optimizedMessages = [...inception, ...recent];
  }

  const contents: any[] = [];

  for (let i = 0; i < optimizedMessages.length; i++) {
    const msg = optimizedMessages[i];
    const role = msg.role === "assistant" ? "model" : "user";
    const parts: any[] = [{ text: msg.content }];

    if (imageUrl && i === optimizedMessages.length - 1 && msg.role === "user") {
      if (imageUrl.startsWith("data:")) {
        const matches = imageUrl.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
        if (matches) {
          parts.push({
            inline_data: {
              mime_type: matches[1],
              data: matches[2],
            },
          });
        }
      } else {
        parts.push({
          file_data: {
            file_uri: imageUrl,
            mime_type: "image/jpeg",
          },
        });
      }
    }

    contents.push({ role, parts });
  }

  // Prioritize real, high-reasoning Gemini models with reliable fallbacks
  const modelsToTry = [
    preferredModel || null,
    "gemini-2.5-flash",
    "gemini-flash-latest",
    "gemini-2.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-2.0-flash",
  ].filter((v, i, a): v is string => Boolean(v) && a.indexOf(v) === i);

  let lastError: Error | null = null;

  for (const model of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: {
            temperature,
            maxOutputTokens: 3500,
          },
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok) {
        const errorText = await res.text();
        console.warn(`[callGemini] ${model} returned ${res.status}:`, errorText.slice(0, 150));
        lastError = new Error(`Gemini (${model}) error (${res.status}): ${errorText}`);
        if (res.status === 401 || res.status === 403 || errorText.includes("API_KEY_INVALID")) break;
        continue;
      }

      const data = await res.json();
      const candidate = data.candidates?.[0];
      const content = candidate?.content?.parts?.[0]?.text || "No response received.";

      return {
        content,
        modelUsed: model,
        provider: "Google Gemini",
      };
    } catch (err: any) {
      console.warn(`[callGemini] Exception on model ${model}:`, err.message);
      lastError = err;
    }
  }

  throw lastError || new Error("Gemini API call failed across all candidate models");
}
