export type GoalCurrency = "INR" | "USD";
export type GoalStatus = "ACTIVE" | "PAUSED" | "COMPLETED" | "ARCHIVED";
export type GoalTradeEntryType = "WIN" | "LOSS" | "BREAKEVEN" | "MISSED";

export interface GoalStyleConfig {
  accentTheme?: "accent" | "profit" | "ai" | "warn";
  defaultViewMode?: "compact" | "detailed";
  customMilestones?: number[];
  showCumulativeActual?: boolean;
}

export interface GoalPlanInput {
  startingCapital: number;
  targetCapital: number;
  profitPercent: number;
  compoundingEnabled: boolean;
  milestoneInterval?: number;
  customMilestones?: number[];
  maxRows?: number;
}

export interface PlannedScheduleRow {
  stepNumber: number;
  plannedStartingCapital: number;
  expectedProfit: number;
  plannedEndingCapital: number;
  isMilestone: boolean;
  milestoneLabel?: string;
}

export interface RecordedGoalTrade {
  id: string;
  goalId: string;
  stepNumber: number;
  tradeId: string | null;
  entryType: string;
  countsAsSuccessfulStep: boolean;
  plannedStartingCapital: number;
  plannedProfit: number;
  plannedEndingCapital: number;
  actualPnl: number;
  actualClosingCapital: number;
  notes: string | null;
  executedAt: string;
  linkedTrade?: {
    id: string;
    instrument: string;
    market: string;
    outcome: string;
    pnl: number;
    date: string;
    setup: string;
  } | null;
}

export interface ChecklistRowView extends PlannedScheduleRow {
  status: "COMPLETED" | "MISSED" | "PENDING" | "IN_PROGRESS_RECOVERY";
  completedRecord: RecordedGoalTrade | null;
  missedRecord: RecordedGoalTrade | null;
  attemptLogs: RecordedGoalTrade[];
  aheadBehindDelta: number | null;
}

export interface GoalSummaryMetrics {
  startingCapital: number;
  targetCapital: number;
  currentActualCapital: number;
  totalActualPnl: number;
  requiredTrades: number;
  successfulCompletedTrades: number;
  lossesLoggedCount: number;
  breakevensLoggedCount: number;
  missedStepsCount: number;
  remainingPlannedTrades: number;
  overallProgressPercent: number;
  compoundingProgressPercent: number;
  stepProgressPercent: number;
  distanceFromTarget: number;
  plannedCapitalAtCompletedCount: number;
  aheadBehindPlanDelta: number;
  projectedFinalCapital: number;
  nextPendingStep: PlannedScheduleRow | null;
  nextMilestoneStep: PlannedScheduleRow | null;
  isTargetAlreadyReached: boolean;
  isScheduleTruncated: boolean;
}

export const MAX_CHECKLIST_ROWS = 2000;

export function formatGoalProgressPct(pct: number): string {
  const safe = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  if (safe === 0) return "0%";
  if (safe < 0.01) return `${safe.toFixed(3)}%`;
  if (safe < 0.1) return `${safe.toFixed(2)}%`;
  return `${safe.toFixed(1)}%`;
}

export function formatGoalMoney(amount: number, currency: GoalCurrency | string = "INR"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isInr = currency !== "USD";
  const sym = isInr ? "₹" : "$";
  const abs = Math.abs(safe);
  const formatted = isInr
    ? abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${safe < 0 ? "-" : ""}${sym}${formatted}`;
}

export function formatGoalCompactMoney(amount: number, currency: GoalCurrency | string = "INR"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isInr = currency !== "USD";
  const sym = isInr ? "₹" : "$";
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";

  if (isInr) {
    if (abs >= 10000000) return `${sign}${sym}${(abs / 10000000).toFixed(2)} Cr`;
    if (abs >= 100000) return `${sign}${sym}${(abs / 100000).toFixed(2)} L`;
    if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(1)}K`;
  } else {
    if (abs >= 1000000) return `${sign}${sym}${(abs / 1000000).toFixed(2)}M`;
    if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(1)}K`;
  }
  return formatGoalMoney(safe, currency);
}

export function validateGoalParameters(input: {
  name?: string;
  startingCapital: number;
  targetCapital: number;
  profitPercent: number;
  compoundingEnabled?: boolean;
  milestoneInterval?: number;
}): { valid: true } | { valid: false; error: string } {
  if (input.name !== undefined && !input.name.trim()) {
    return { valid: false, error: "Goal name is required." };
  }
  if (!Number.isFinite(input.startingCapital) || input.startingCapital <= 0) {
    return { valid: false, error: "Starting capital must be greater than zero." };
  }
  if (input.startingCapital > 1e14) {
    return { valid: false, error: "Starting capital exceeds maximum supported limit." };
  }
  if (!Number.isFinite(input.targetCapital) || input.targetCapital <= 0) {
    return { valid: false, error: "Target capital must be greater than zero." };
  }
  if (input.targetCapital > 1e15) {
    return { valid: false, error: "Target capital exceeds maximum supported limit." };
  }
  if (!Number.isFinite(input.profitPercent) || input.profitPercent <= 0 || input.profitPercent > 1000) {
    return {
      valid: false,
      error: "Expected profit percentage per trade must be between 0.01% and 1000%.",
    };
  }
  if (
    input.milestoneInterval !== undefined &&
    (!Number.isFinite(input.milestoneInterval) ||
      input.milestoneInterval < 1 ||
      input.milestoneInterval > 500)
  ) {
    return { valid: false, error: "Milestone interval must be between 1 and 500 trades." };
  }
  return { valid: true };
}

/**
 * Exact theoretical successful trade count using unrounded logarithmic / linear formula:
 * Compounding: ceil(log(target / start) / log(1 + r))
 * Linear (non-compounding): ceil((target - start) / (start * r))
 */
export function calculateRequiredTrades(input: {
  startingCapital: number;
  targetCapital: number;
  profitPercent: number;
  compoundingEnabled: boolean;
}): number {
  const { startingCapital, targetCapital, profitPercent, compoundingEnabled } = input;
  if (
    !Number.isFinite(startingCapital) ||
    !Number.isFinite(targetCapital) ||
    !Number.isFinite(profitPercent) ||
    startingCapital <= 0 ||
    profitPercent <= 0
  ) {
    return 0;
  }

  if (targetCapital <= startingCapital) {
    return 0;
  }

  if (compoundingEnabled) {
    const ratio = targetCapital / startingCapital;
    const growthFactor = 1 + profitPercent / 100;
    const raw = Math.log(ratio) / Math.log(growthFactor);
    if (!Number.isFinite(raw)) return 0;
    // Guard against IEEE-754 representation drift like 2.0000000000000004
    const rounded = Math.round(raw);
    if (Math.abs(raw - rounded) < 1e-11) return rounded;
    return Math.ceil(raw);
  }

  const flatProfit = startingCapital * (profitPercent / 100);
  if (flatProfit <= 0) return 0;
  const rawLinear = (targetCapital - startingCapital) / flatProfit;
  const roundedLinear = Math.round(rawLinear);
  if (Math.abs(rawLinear - roundedLinear) < 1e-11) return roundedLinear;
  return Math.ceil(rawLinear);
}

/**
 * Dynamically generates the full compounding or linear checklist without rounding intermediate values.
 */
export function generateCompoundingSchedule(input: GoalPlanInput): {
  requiredTrades: number;
  rows: PlannedScheduleRow[];
  isTruncated: boolean;
  projectedFinalCapital: number;
} {
  const requiredTrades = calculateRequiredTrades(input);
  if (requiredTrades <= 0) {
    return {
      requiredTrades: 0,
      rows: [],
      isTruncated: false,
      projectedFinalCapital: input.startingCapital,
    };
  }

  const maxRows = input.maxRows ?? MAX_CHECKLIST_ROWS;
  const generateCount = Math.min(requiredTrades, maxRows);
  const milestoneEvery = Math.max(1, Math.floor(input.milestoneInterval || 10));
  const customSet = new Set(
    (input.customMilestones || []).filter((n) => Number.isInteger(n) && n > 0)
  );

  const rows: PlannedScheduleRow[] = [];
  let runningCapital = input.startingCapital;
  const flatProfit = input.startingCapital * (input.profitPercent / 100);

  for (let step = 1; step <= generateCount; step++) {
    const plannedStartingCapital = runningCapital;
    const expectedProfit = input.compoundingEnabled
      ? plannedStartingCapital * (input.profitPercent / 100)
      : flatProfit;
    const plannedEndingCapital = plannedStartingCapital + expectedProfit;

    const isFinalTarget = step === requiredTrades;
    const isIntervalMilestone = step % milestoneEvery === 0;
    const isCustomMilestone = customSet.has(step);
    const isMilestone = isFinalTarget || isIntervalMilestone || isCustomMilestone;

    let milestoneLabel: string | undefined;
    if (isFinalTarget) milestoneLabel = "Final Goal Target";
    else if (isCustomMilestone) milestoneLabel = `Custom Milestone #${step}`;
    else if (isIntervalMilestone) milestoneLabel = `Stage Milestone #${step}`;

    rows.push({
      stepNumber: step,
      plannedStartingCapital,
      expectedProfit,
      plannedEndingCapital,
      isMilestone,
      milestoneLabel,
    });

    runningCapital = plannedEndingCapital;
  }

  // Exact analytical projected final capital even when truncated > maxRows
  const projectedFinalCapital = input.compoundingEnabled
    ? input.startingCapital * Math.pow(1 + input.profitPercent / 100, requiredTrades)
    : input.startingCapital + flatProfit * requiredTrades;

  return {
    requiredTrades,
    rows,
    isTruncated: requiredTrades > maxRows,
    projectedFinalCapital,
  };
}

/**
 * Reconciles planned compounding steps with actual recorded GoalTrade results.
 * Losing trades affect real capital and are attached as attempts, but NEVER count as
 * a completed successful compounding step.
 */
export function buildGoalChecklistAndMetrics(
  goal: {
    startingCapital: number;
    targetCapital: number;
    profitPercent: number;
    compoundingEnabled: boolean;
    milestoneInterval?: number;
    customStyleJson?: GoalStyleConfig | null;
  },
  recordedTrades: RecordedGoalTrade[]
): {
  summary: GoalSummaryMetrics;
  checklistRows: ChecklistRowView[];
  extraHistoricalRows: RecordedGoalTrade[];
} {
  const customMilestones = Array.isArray(goal.customStyleJson?.customMilestones)
    ? goal.customStyleJson?.customMilestones
    : [];

  const schedule = generateCompoundingSchedule({
    startingCapital: goal.startingCapital,
    targetCapital: goal.targetCapital,
    profitPercent: goal.profitPercent,
    compoundingEnabled: goal.compoundingEnabled,
    milestoneInterval: goal.milestoneInterval,
    customMilestones,
  });

  // Sort chronologically to compute accurate cumulative actual capital trajectory
  const sortedLogs = [...recordedTrades].sort(
    (a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()
  );

  let runningActualCapital = goal.startingCapital;
  let totalActualPnl = 0;
  let successfulCompletedTrades = 0;
  let lossesLoggedCount = 0;
  let breakevensLoggedCount = 0;
  let missedStepsCount = 0;

  const byStep = new Map<number, RecordedGoalTrade[]>();
  const extraHistoricalRows: RecordedGoalTrade[] = [];

  for (const log of sortedLogs) {
    if (log.entryType !== "MISSED") {
      runningActualCapital += log.actualPnl;
      totalActualPnl += log.actualPnl;
    }

    if (log.countsAsSuccessfulStep && log.entryType === "WIN") {
      successfulCompletedTrades++;
    } else if (log.entryType === "LOSS") {
      lossesLoggedCount++;
    } else if (log.entryType === "BREAKEVEN") {
      breakevensLoggedCount++;
    } else if (log.entryType === "MISSED") {
      missedStepsCount++;
    }

    const existing = byStep.get(log.stepNumber) || [];
    existing.push(log);
    byStep.set(log.stepNumber, existing);

    if (log.stepNumber > schedule.requiredTrades || log.stepNumber < 1) {
      extraHistoricalRows.push(log);
    }
  }

  const checklistRows: ChecklistRowView[] = schedule.rows.map((planned) => {
    const logsForStep = byStep.get(planned.stepNumber) || [];
    const completedRecord =
      logsForStep.find((l) => l.countsAsSuccessfulStep && l.entryType === "WIN") || null;
    const missedRecord =
      !completedRecord ? logsForStep.find((l) => l.entryType === "MISSED") || null : null;

    let status: ChecklistRowView["status"] = "PENDING";
    if (completedRecord) {
      status = "COMPLETED";
    } else if (missedRecord) {
      status = "MISSED";
    } else if (logsForStep.some((l) => l.entryType === "LOSS" || l.entryType === "BREAKEVEN")) {
      status = "IN_PROGRESS_RECOVERY";
    }

    // Compare actual closing capital (or historical snapshot) vs this step's planned ending capital
    const aheadBehindDelta = completedRecord
      ? completedRecord.actualClosingCapital - planned.plannedEndingCapital
      : logsForStep.length > 0
      ? logsForStep[logsForStep.length - 1].actualClosingCapital - planned.plannedEndingCapital
      : null;

    return {
      ...planned,
      status,
      completedRecord,
      missedRecord,
      attemptLogs: logsForStep,
      aheadBehindDelta,
    };
  });

  // Planned capital expected after `successfulCompletedTrades` successful trades
  const plannedCapitalAtCompletedCount =
    successfulCompletedTrades <= 0
      ? goal.startingCapital
      : goal.compoundingEnabled
      ? goal.startingCapital * Math.pow(1 + goal.profitPercent / 100, successfulCompletedTrades)
      : goal.startingCapital +
        goal.startingCapital * (goal.profitPercent / 100) * successfulCompletedTrades;

  const aheadBehindPlanDelta = runningActualCapital - plannedCapitalAtCompletedCount;

  const totalGainNeeded = goal.targetCapital - goal.startingCapital;
  const overallProgressPercent =
    totalGainNeeded <= 0
      ? 100
      : Math.max(
          0,
          Math.min(100, ((runningActualCapital - goal.startingCapital) / totalGainNeeded) * 100)
        );

  const compoundingProgressPercent =
    totalGainNeeded <= 0
      ? 100
      : goal.compoundingEnabled && runningActualCapital > 0 && goal.startingCapital > 0 && goal.targetCapital > goal.startingCapital
      ? Math.max(
          0,
          Math.min(
            100,
            (Math.log(runningActualCapital / goal.startingCapital) /
              Math.log(goal.targetCapital / goal.startingCapital)) *
              100
          )
        )
      : overallProgressPercent;

  const stepProgressPercent =
    schedule.requiredTrades <= 0
      ? 100
      : Math.max(
          0,
          Math.min(100, (successfulCompletedTrades / schedule.requiredTrades) * 100)
        );

  const distanceFromTarget = Math.max(0, goal.targetCapital - runningActualCapital);
  const remainingPlannedTrades = Math.max(
    0,
    schedule.requiredTrades - successfulCompletedTrades
  );

  const nextPendingRow =
    checklistRows.find((r) => r.status === "PENDING" || r.status === "IN_PROGRESS_RECOVERY") ||
    null;
  const nextMilestoneRow =
    checklistRows.find(
      (r) =>
        r.isMilestone && (r.status === "PENDING" || r.status === "IN_PROGRESS_RECOVERY")
    ) || null;

  return {
    summary: {
      startingCapital: goal.startingCapital,
      targetCapital: goal.targetCapital,
      currentActualCapital: runningActualCapital,
      totalActualPnl,
      requiredTrades: schedule.requiredTrades,
      successfulCompletedTrades,
      lossesLoggedCount,
      breakevensLoggedCount,
      missedStepsCount,
      remainingPlannedTrades,
      overallProgressPercent,
      compoundingProgressPercent,
      stepProgressPercent,
      distanceFromTarget,
      plannedCapitalAtCompletedCount,
      aheadBehindPlanDelta,
      projectedFinalCapital: schedule.projectedFinalCapital,
      nextPendingStep: nextPendingRow,
      nextMilestoneStep: nextMilestoneRow,
      isTargetAlreadyReached: goal.targetCapital <= goal.startingCapital,
      isScheduleTruncated: schedule.isTruncated,
    },
    checklistRows,
    extraHistoricalRows,
  };
}
