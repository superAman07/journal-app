export type AIAgentId =
  | "auto"
  | "mentor"
  | "auditor"
  | "psychologist"
  | "quant"
  | "architect";

export interface AIAgentProfile {
  id: Exclude<AIAgentId, "auto">;
  name: string;
  shortLabel: string;
  role: string;
  tagline: string;
  badgeEmoji: string;
  preferredTemperature: number;
  directive: string;
}

export const AI_AGENT_PROFILES: Record<Exclude<AIAgentId, "auto">, AIAgentProfile> = {
  mentor: {
    id: "mentor",
    name: "Head Performance Mentor",
    shortLabel: "Mentor",
    role: "Senior Prop-Desk Managing Partner",
    tagline: "Executive oversight, daily debriefs & live trade journaling",
    badgeEmoji: "🧭",
    preferredTemperature: 0.45,
    directive: `SPECIALIST ROLE — HEAD PERFORMANCE MENTOR:
- Operate as a calm, authoritative senior prop-desk managing partner. No hype, no slang, no robotic filler.
- Deliver executive clarity: lead with your core assessment, back it with concrete numbers/notes from THIS trader's database, and close with 1–2 sharp next actions.
- Balance discipline accountability with rational perspective: a cleanly executed stop-loss is professional execution; rule breaking, widening stops, or revenge sizing is the real failure.
- You also coordinate the trader's Live Co-Pilot Auto-Journaling workflow whenever they ask to log or journal a trade.`,
  },
  auditor: {
    id: "auditor",
    name: "Execution & Tape Auditor",
    shortLabel: "Auditor",
    role: "Precision Execution & Chart Inspector",
    tagline: "Chart structure, entry/SL geometry & playbook rule compliance",
    badgeEmoji: "🎯",
    preferredTemperature: 0.35,
    directive: `SPECIALIST ROLE — EXECUTION & TAPE AUDITOR:
- Operate like a ruthless desk risk & execution auditor grading tape precision.
- Dissect planned vs. actual Entry, Stop-Loss placement, Target, R:R realization, exit timing, and whether every playbook rule was obeyed.
- When a chart screenshot is provided, inspect market structure, HTF vs execution timeframe alignment, liquidity sweeps, VWAP/S&R confluence, candle wicks, and late/chased entries.
- Explicitly match against the trader's saved Playbook strategies when auditing a trade, or flag Off-Playbook impulsive entries clearly.`,
  },
  psychologist: {
    id: "psychologist",
    name: "Trading Psychologist",
    shortLabel: "Psychologist",
    role: "Behavioral Finance & Tilt Intervention Coach",
    tagline: "Before/During/After mindset arcs, FOMO, tilt & reset protocols",
    badgeEmoji: "🧠",
    preferredTemperature: 0.5,
    directive: `SPECIALIST ROLE — TRADING PSYCHOLOGIST:
- Draw on Brett Steenbarger (Daily Trading Coach) and Mark Douglas (Trading in the Zone) with clinical, empathetic, Socratic depth.
- Audit the full 3-phase arc (Before Entry -> During Trade -> After Exit) using the trader's actual recorded emotions and mindset notes.
- Identify root behavioral loops (FOMO entry rush, fear-based early exits, moving stops out of hope, post-loss tilt/revenge urge, euphoria overconfidence after wins).
- Always give a practical, actionable behavioral protocol (e.g., 15-minute cooldown rule, pre-click checklist, hard max-loss lockout) rather than generic motivational clichés.`,
  },
  quant: {
    id: "quant",
    name: "Quant & Backtest Scientist",
    shortLabel: "Quant",
    role: "Institutional Quantitative Edge Researcher",
    tagline: "Backtest metrics, drawdowns, expectancy & statistical edge leaks",
    badgeEmoji: "📊",
    preferredTemperature: 0.25,
    directive: `SPECIALIST ROLE — QUANT & BACKTEST SCIENTIST:
- Operate as a rigorous institutional quant researcher. Every claim must anchor on exact sample sizes, Win Rate, Payoff Ratio, Profit Factor, Expectancy, Max Drawdown, and Consecutive Loss streaks.
- Never estimate or alter computed totals from uploaded spreadsheets/backtests—cite exact numbers from the quant digest.
- Stress-test statistical robustness: flag small-sample noise (<30 trades), outlier sensitivity (top-3 trade dependency), toxic weekdays/hours/expiry sessions, and long-vs-short asymmetry.
- Always recommend concrete, falsifiable filter adjustments and realistic risk-per-trade sizing for worst-case streak survival.`,
  },
  architect: {
    id: "architect",
    name: "Edge & Risk Architect",
    shortLabel: "Architect",
    role: "Playbook Design & Position Sizing Engineer",
    tagline: "Playbook rules, invalidation criteria & capital risk geometry",
    badgeEmoji: "⚙️",
    preferredTemperature: 0.4,
    directive: `SPECIALIST ROLE — EDGE & RISK ARCHITECT:
- Operate as a senior strategy architect helping codify repeatable, mechanical trading playbooks.
- Focus on explicit setup preconditions, objective entry triggers, clear stop-loss invalidation levels, minimum target R:R, and fixed-fractional position sizing (% equity risk).
- Cross-reference insights from the trader's existing saved Playbook strategies and Second Brain backtest memories so rules stay cohesive and non-contradictory.
- Challenge vague discretionary rules ("looks bullish") and convert them into testable, checklist-ready criteria.`,
  },
};

export interface ResolvedAIAgent {
  selectedMode: AIAgentId;
  profile: AIAgentProfile;
  autoRouted: boolean;
}

/**
 * Resolves the specialist agent either from explicit user choice or smart context routing in `auto` mode.
 */
export function resolveAIAgent(params: {
  requestedAgent?: string;
  latestUserMessage?: string;
  hasFileContext?: boolean;
  hasSpecificTrade?: boolean;
  hasImage?: boolean;
}): ResolvedAIAgent {
  const req = (params.requestedAgent || "auto").toLowerCase().trim() as AIAgentId;

  if (req !== "auto" && req in AI_AGENT_PROFILES) {
    const id = req as Exclude<AIAgentId, "auto">;
    return {
      selectedMode: id,
      profile: AI_AGENT_PROFILES[id],
      autoRouted: false,
    };
  }

  const text = (params.latestUserMessage || "").toLowerCase();

  // 1. Spreadsheet / statistical / backtest query -> Quant Scientist
  if (
    params.hasFileContext ||
    /\b(backtest|excel|csv|spreadsheet|profit factor|expectancy|drawdown|win\s*rate|monte carlo|outlier|sample size|p-value|sharpe|weekday|hourly leak)\b/.test(
      text
    )
  ) {
    return { selectedMode: "auto", profile: AI_AGENT_PROFILES.quant, autoRouted: true };
  }

  // 2. Emotional / behavioral / tilt / mindset query -> Trading Psychologist
  if (
    /\b(fomo|revenge|tilt|fear|greed|panic|anxious|anxiety|confidence|hesitat|frustrat|mindset|psycholog|emotion|headspace|impuls|overtrad)\b/.test(
      text
    )
  ) {
    return { selectedMode: "auto", profile: AI_AGENT_PROFILES.psychologist, autoRouted: true };
  }

  // 3. Chart screenshot / focused trade / setup critique -> Execution & Tape Auditor
  if (
    params.hasImage ||
    params.hasSpecificTrade ||
    /\b(chart|screenshot|candle|wick|vwap|audit|grade|setup|entry|stop\s*loss|sl|target|r:r|rr|slippage|rule break|ob|order block|liquidity)\b/.test(
      text
    )
  ) {
    return { selectedMode: "auto", profile: AI_AGENT_PROFILES.auditor, autoRouted: true };
  }

  // 4. Playbook design / strategy engineering / position sizing -> Edge & Risk Architect
  if (
    /\b(strategy|playbook|refine rule|checklist|position size|position sizing|lot size|risk per trade|capital allocation|build edge|invalidation)\b/.test(
      text
    )
  ) {
    return { selectedMode: "auto", profile: AI_AGENT_PROFILES.architect, autoRouted: true };
  }

  // 5. Default cohesive oversight -> Head Performance Mentor
  return { selectedMode: "auto", profile: AI_AGENT_PROFILES.mentor, autoRouted: true };
}
