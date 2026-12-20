"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { isIndianMarket } from "@/lib/utils/currency";
import {
  validateGoalParameters,
  generateCompoundingSchedule,
  GoalCurrency,
  GoalStatus,
  GoalStyleConfig,
  GoalTradeEntryType,
  RecordedGoalTrade,
} from "@/lib/utils/compounding";

export interface GoalActionResult<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
}

export interface TradingGoalDTO {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  startingCapital: number;
  targetCapital: number;
  profitPercent: number;
  compoundingEnabled: boolean;
  currency: GoalCurrency;
  status: GoalStatus;
  milestoneInterval: number;
  customStyleJson: GoalStyleConfig | null;
  deadline: string | null;
  createdAt: string;
  updatedAt: string;
  goalTrades: RecordedGoalTrade[];
}

export interface LinkableTradeOption {
  id: string;
  instrument: string;
  market: string;
  outcome: string;
  pnl: number;
  actualRR: number;
  date: string;
  setup: string;
}

function serializeGoal(g: any): TradingGoalDTO {
  return {
    id: g.id,
    userId: g.userId,
    name: g.name,
    description: g.description ?? null,
    startingCapital: Number(g.startingCapital),
    targetCapital: Number(g.targetCapital),
    profitPercent: Number(g.profitPercent),
    compoundingEnabled: Boolean(g.compoundingEnabled),
    currency: (g.currency === "USD" ? "USD" : "INR") as GoalCurrency,
    status: (["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"].includes(g.status)
      ? g.status
      : "ACTIVE") as GoalStatus,
    milestoneInterval: Number(g.milestoneInterval || 10),
    customStyleJson: (g.customStyleJson as GoalStyleConfig) || null,
    deadline: g.deadline ? new Date(g.deadline).toISOString() : null,
    createdAt: new Date(g.createdAt).toISOString(),
    updatedAt: new Date(g.updatedAt).toISOString(),
    goalTrades: (g.goalTrades || []).map((gt: any) => ({
      id: gt.id,
      goalId: gt.goalId,
      stepNumber: Number(gt.stepNumber),
      tradeId: gt.tradeId ?? null,
      entryType: gt.entryType,
      countsAsSuccessfulStep: Boolean(gt.countsAsSuccessfulStep),
      plannedStartingCapital: Number(gt.plannedStartingCapital),
      plannedProfit: Number(gt.plannedProfit),
      plannedEndingCapital: Number(gt.plannedEndingCapital),
      actualPnl: Number(gt.actualPnl),
      actualClosingCapital: Number(gt.actualClosingCapital),
      notes: gt.notes ?? null,
      executedAt: new Date(gt.executedAt).toISOString(),
      linkedTrade: gt.trade
        ? {
            id: gt.trade.id,
            instrument: gt.trade.instrument,
            market: gt.trade.market,
            outcome: gt.trade.outcome,
            pnl: Number(gt.trade.pnl),
            date: new Date(gt.trade.date).toISOString(),
            setup: gt.trade.setup,
          }
        : null,
    })),
  };
}

/**
 * Recalculates actualClosingCapital sequentially across all chronological GoalTrade records for a goal.
 */
async function recalculateGoalRunningBalances(tx: any, goalId: string, startingCapital: number) {
  const logs = await tx.goalTrade.findMany({
    where: { goalId },
    orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }],
  });

  let running = startingCapital;
  for (const log of logs) {
    if (log.entryType !== "MISSED") {
      running += Number(log.actualPnl);
    }
    if (Math.abs(Number(log.actualClosingCapital) - running) > 1e-6) {
      await tx.goalTrade.update({
        where: { id: log.id },
        data: { actualClosingCapital: running },
      });
    }
  }
}

export async function getUserTradingGoals(): Promise<{
  goals: TradingGoalDTO[];
  linkableTrades: LinkableTradeOption[];
}> {
  const session = await auth();
  if (!session?.user?.id) {
    return { goals: [], linkableTrades: [] };
  }

  const [goals, trades] = await Promise.all([
    prisma.tradingGoal.findMany({
      where: { userId: session.user.id },
      include: {
        goalTrades: {
          orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }],
          include: {
            trade: {
              select: {
                id: true,
                instrument: true,
                market: true,
                outcome: true,
                pnl: true,
                date: true,
                setup: true,
              },
            },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.trade.findMany({
      where: { userId: session.user.id },
      orderBy: { date: "desc" },
      take: 150,
      select: {
        id: true,
        instrument: true,
        market: true,
        outcome: true,
        pnl: true,
        actualRR: true,
        date: true,
        setup: true,
      },
    }),
  ]);

  return {
    goals: goals.map(serializeGoal),
    linkableTrades: trades.map((t) => ({
      id: t.id,
      instrument: t.instrument,
      market: t.market,
      outcome: t.outcome,
      pnl: Number(t.pnl),
      actualRR: Number(t.actualRR),
      date: t.date.toISOString(),
      setup: t.setup,
    })),
  };
}

export async function createTradingGoal(input: {
  name: string;
  description?: string;
  startingCapital: number;
  targetCapital: number;
  profitPercent: number;
  compoundingEnabled: boolean;
  currency?: GoalCurrency;
  milestoneInterval?: number;
  customStyleJson?: GoalStyleConfig;
  deadline?: string | null;
}): Promise<GoalActionResult<TradingGoalDTO>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized. Please sign in." };
  }

  const { getUserEntitlements } = await import("@/lib/services/subscription-service");
  const { FREE_MAX_ACTIVE_GOALS } = await import("@/lib/config/subscription-plans");
  const { logUserActivity } = await import("@/lib/services/activity-service");

  const entitlements = await getUserEntitlements(session.user.id);
  if (!entitlements?.isPro) {
    const existingGoalsCount = await prisma.tradingGoal.count({
      where: {
        userId: session.user.id,
        status: { not: "ARCHIVED" },
      },
    });
    if (existingGoalsCount >= FREE_MAX_ACTIVE_GOALS) {
      return {
        success: false,
        message:
          "Free plan allows 1 active compounding goal. Upgrade to Pro to create unlimited goals.",
      };
    }
  }

  const startingCapital = Number(input.startingCapital);
  const targetCapital = Number(input.targetCapital);
  const profitPercent = Number(input.profitPercent);
  const milestoneInterval = input.milestoneInterval ? Number(input.milestoneInterval) : 10;

  const check = validateGoalParameters({
    name: input.name,
    startingCapital,
    targetCapital,
    profitPercent,
    compoundingEnabled: input.compoundingEnabled,
    milestoneInterval,
  });

  if (!check.valid) {
    return { success: false, message: check.error };
  }

  try {
    const created = await prisma.tradingGoal.create({
      data: {
        userId: session.user.id,
        name: input.name.trim().slice(0, 120),
        description: input.description?.trim() ? input.description.trim().slice(0, 1000) : null,
        startingCapital,
        targetCapital,
        profitPercent,
        compoundingEnabled: Boolean(input.compoundingEnabled),
        currency: input.currency === "USD" ? "USD" : "INR",
        status: "ACTIVE",
        milestoneInterval: Math.max(1, Math.min(500, Math.round(milestoneInterval))),
        customStyleJson: (input.customStyleJson || {}) as any,
        deadline: input.deadline ? new Date(input.deadline) : null,
      },
      include: { goalTrades: true },
    });

    revalidatePath("/goals");
    revalidatePath("/");
    logUserActivity(session.user.id, "GOAL_CREATE", created.name);
    return {
      success: true,
      message: "Trading goal created cleanly.",
      data: serializeGoal(created),
    };
  } catch (err: any) {
    console.error("[createTradingGoal] Error:", err);
    return { success: false, message: err?.message || "Failed to create trading goal." };
  }
}

export async function updateTradingGoal(
  goalId: string,
  input: {
    name: string;
    description?: string | null;
    startingCapital: number;
    targetCapital: number;
    profitPercent: number;
    compoundingEnabled: boolean;
    currency?: GoalCurrency;
    milestoneInterval?: number;
    customStyleJson?: GoalStyleConfig;
    deadline?: string | null;
  }
): Promise<GoalActionResult<TradingGoalDTO>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  const existing = await prisma.tradingGoal.findFirst({
    where: { id: goalId, userId: session.user.id },
  });
  if (!existing) {
    return { success: false, message: "Goal not found or access denied." };
  }

  const startingCapital = Number(input.startingCapital);
  const targetCapital = Number(input.targetCapital);
  const profitPercent = Number(input.profitPercent);
  const milestoneInterval = input.milestoneInterval ? Number(input.milestoneInterval) : 10;

  const check = validateGoalParameters({
    name: input.name,
    startingCapital,
    targetCapital,
    profitPercent,
    compoundingEnabled: input.compoundingEnabled,
    milestoneInterval,
  });

  if (!check.valid) {
    return { success: false, message: check.error };
  }

  try {
    // Only updates goal configuration; historical GoalTrade rows keep their recorded snapshots & actual P&L intact.
    const updated = await prisma.tradingGoal.update({
      where: { id: existing.id },
      data: {
        name: input.name.trim().slice(0, 120),
        description: input.description?.trim() ? input.description.trim().slice(0, 1000) : null,
        startingCapital,
        targetCapital,
        profitPercent,
        compoundingEnabled: Boolean(input.compoundingEnabled),
        currency: input.currency === "USD" ? "USD" : "INR",
        milestoneInterval: Math.max(1, Math.min(500, Math.round(milestoneInterval))),
        ...(input.customStyleJson !== undefined
          ? { customStyleJson: input.customStyleJson as any }
          : {}),
        deadline: input.deadline ? new Date(input.deadline) : null,
      },
      include: {
        goalTrades: {
          orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }],
          include: {
            trade: {
              select: {
                id: true,
                instrument: true,
                market: true,
                outcome: true,
                pnl: true,
                date: true,
                setup: true,
              },
            },
          },
        },
      },
    });

    revalidatePath("/goals");
    revalidatePath("/");
    return {
      success: true,
      message: "Goal parameters updated (historical completed trades preserved).",
      data: serializeGoal(updated),
    };
  } catch (err: any) {
    console.error("[updateTradingGoal] Error:", err);
    return { success: false, message: err?.message || "Failed to update goal." };
  }
}

export async function updateTradingGoalStatus(
  goalId: string,
  status: GoalStatus
): Promise<GoalActionResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  if (!["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"].includes(status)) {
    return { success: false, message: "Invalid goal status." };
  }

  const existing = await prisma.tradingGoal.findFirst({
    where: { id: goalId, userId: session.user.id },
  });
  if (!existing) {
    return { success: false, message: "Goal not found." };
  }

  await prisma.tradingGoal.update({
    where: { id: existing.id },
    data: { status },
  });

  revalidatePath("/goals");
  revalidatePath("/");
  return { success: true, message: `Goal status set to ${status}.` };
}

export async function deleteTradingGoal(goalId: string): Promise<GoalActionResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  const deleted = await prisma.tradingGoal.deleteMany({
    where: { id: goalId, userId: session.user.id },
  });

  if (deleted.count === 0) {
    return { success: false, message: "Goal not found or already deleted." };
  }

  revalidatePath("/goals");
  revalidatePath("/");
  return { success: true, message: "Goal permanently deleted." };
}

export async function recordGoalTradeStep(input: {
  goalId: string;
  stepNumber: number;
  tradeId?: string | null;
  entryType?: GoalTradeEntryType;
  actualPnl?: number | null;
  actualClosingCapital?: number | null;
  notes?: string | null;
  executedAt?: string | null;
  usdInrRate?: number;
}): Promise<GoalActionResult<RecordedGoalTrade>> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  const goal = await prisma.tradingGoal.findFirst({
    where: { id: input.goalId, userId: session.user.id },
    include: {
      goalTrades: {
        orderBy: [{ executedAt: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!goal) {
    return { success: false, message: "Goal not found or access denied." };
  }

  if (goal.status === "PAUSED") {
    return { success: false, message: "Goal is paused. Resume it before logging trades." };
  }
  if (goal.status === "ARCHIVED") {
    return { success: false, message: "Goal is archived. Reactivate it to log trades." };
  }

  const stepNumber = Math.floor(Number(input.stepNumber));
  if (!Number.isFinite(stepNumber) || stepNumber < 1) {
    return { success: false, message: "Invalid step number." };
  }

  const { getUserEntitlements } = await import("@/lib/services/subscription-service");
  const { FREE_MAX_GOAL_STEPS } = await import("@/lib/config/subscription-plans");
  const entitlements = await getUserEntitlements(session.user.id);
  if (!entitlements?.isPro && stepNumber > FREE_MAX_GOAL_STEPS) {
    return {
      success: false,
      message: `Free plan supports steps 1–${FREE_MAX_GOAL_STEPS}. Upgrade to Pro to unlock step #${stepNumber} and full compounding schedules.`,
    };
  }

  // Validate linked journal entry & enforce zero-duplicate linking
  let linkedTradeRecord: any = null;
  if (input.tradeId) {
    linkedTradeRecord = await prisma.trade.findFirst({
      where: { id: input.tradeId, userId: session.user.id },
    });
    if (!linkedTradeRecord) {
      return { success: false, message: "Selected journal trade was not found." };
    }

    const duplicate = goal.goalTrades.find((gt) => gt.tradeId === linkedTradeRecord.id);
    if (duplicate) {
      return {
        success: false,
        message: "This journal entry is already linked to this goal (duplicate prevented).",
      };
    }
  }

  // Compute exact planned snapshot for this step without intermediate rounding
  const customMilestones = Array.isArray((goal.customStyleJson as any)?.customMilestones)
    ? ((goal.customStyleJson as any).customMilestones as number[])
    : [];
  const schedule = generateCompoundingSchedule({
    startingCapital: goal.startingCapital,
    targetCapital: goal.targetCapital,
    profitPercent: goal.profitPercent,
    compoundingEnabled: goal.compoundingEnabled,
    milestoneInterval: goal.milestoneInterval,
    customMilestones,
    maxRows: Math.max(stepNumber, 2000),
  });

  const plannedRow = schedule.rows.find((r) => r.stepNumber === stepNumber);
  const plannedStartingCapital = plannedRow ? plannedRow.plannedStartingCapital : goal.startingCapital;
  const plannedProfit = plannedRow
    ? plannedRow.expectedProfit
    : goal.startingCapital * (goal.profitPercent / 100);
  const plannedEndingCapital = plannedRow
    ? plannedRow.plannedEndingCapital
    : plannedStartingCapital + plannedProfit;

  // Current real capital before this trade
  let currentCapitalBefore = Number(goal.startingCapital);
  for (const log of goal.goalTrades) {
    if (log.entryType !== "MISSED") {
      currentCapitalBefore += Number(log.actualPnl);
    }
  }

  let resolvedEntryType: GoalTradeEntryType = input.entryType || "WIN";
  let resolvedActualPnl = 0;

  if (resolvedEntryType === "MISSED") {
    resolvedActualPnl = 0;
  } else if (
    input.actualPnl !== undefined &&
    input.actualPnl !== null &&
    Number.isFinite(Number(input.actualPnl))
  ) {
    resolvedActualPnl = Number(input.actualPnl);
  } else if (
    input.actualClosingCapital !== undefined &&
    input.actualClosingCapital !== null &&
    Number.isFinite(Number(input.actualClosingCapital))
  ) {
    resolvedActualPnl = Number(input.actualClosingCapital) - currentCapitalBefore;
  } else if (linkedTradeRecord) {
    const rawPnl = Number(linkedTradeRecord.pnl || 0);
    const rate = input.usdInrRate && input.usdInrRate > 0 ? input.usdInrRate : 85;
    const tradeIsInr = isIndianMarket(linkedTradeRecord.market || "");
    if (goal.currency === "INR" && !tradeIsInr) {
      resolvedActualPnl = rawPnl * rate;
    } else if (goal.currency === "USD" && tradeIsInr) {
      resolvedActualPnl = rawPnl / rate;
    } else {
      resolvedActualPnl = rawPnl;
    }
  } else if (resolvedEntryType === "WIN") {
    resolvedActualPnl = plannedProfit;
  }

  if (!Number.isFinite(resolvedActualPnl)) {
    return { success: false, message: "Invalid actual profit/loss value." };
  }

  // Strictly prevent negative/zero trades from ever counting as successful compounding steps
  if (resolvedEntryType !== "MISSED") {
    if (resolvedActualPnl < 0) {
      resolvedEntryType = "LOSS";
    } else if (resolvedActualPnl === 0) {
      resolvedEntryType = "BREAKEVEN";
    } else {
      resolvedEntryType = "WIN";
    }
  }

  const countsAsSuccessfulStep = resolvedEntryType === "WIN" && resolvedActualPnl > 0;

  // Check if this step already has a successful WIN completion
  if (countsAsSuccessfulStep) {
    const alreadyWon = goal.goalTrades.find(
      (gt) => gt.stepNumber === stepNumber && gt.countsAsSuccessfulStep && gt.entryType === "WIN"
    );
    if (alreadyWon) {
      return {
        success: false,
        message: `Trade #${stepNumber} is already completed as a successful compounding step.`,
      };
    }
  }

  const userId = session.user.id;
  const closingCapital =
    resolvedEntryType === "MISSED" ? currentCapitalBefore : currentCapitalBefore + resolvedActualPnl;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.goalTrade.create({
        data: {
          goalId: goal.id,
          userId,
          stepNumber,
          tradeId: linkedTradeRecord ? linkedTradeRecord.id : null,
          entryType: resolvedEntryType,
          countsAsSuccessfulStep,
          plannedStartingCapital,
          plannedProfit,
          plannedEndingCapital,
          actualPnl: resolvedActualPnl,
          actualClosingCapital: closingCapital,
          notes: input.notes?.trim() ? input.notes.trim().slice(0, 1000) : null,
          executedAt: input.executedAt ? new Date(input.executedAt) : new Date(),
        },
        include: {
          trade: {
            select: {
              id: true,
              instrument: true,
              market: true,
              outcome: true,
              pnl: true,
              date: true,
              setup: true,
            },
          },
        },
      });

      await recalculateGoalRunningBalances(tx, goal.id, goal.startingCapital);
      return row;
    });

    revalidatePath("/goals");
    revalidatePath("/");

    return {
      success: true,
      message: countsAsSuccessfulStep
        ? `Trade #${stepNumber} completed cleanly!`
        : resolvedEntryType === "LOSS"
        ? `Loss recorded cleanly at Step #${stepNumber} (step remains open for compounding).`
        : `Step #${stepNumber} updated.`,
      data: {
        id: created.id,
        goalId: created.goalId,
        stepNumber: created.stepNumber,
        tradeId: created.tradeId ?? null,
        entryType: created.entryType,
        countsAsSuccessfulStep: created.countsAsSuccessfulStep,
        plannedStartingCapital: Number(created.plannedStartingCapital),
        plannedProfit: Number(created.plannedProfit),
        plannedEndingCapital: Number(created.plannedEndingCapital),
        actualPnl: Number(created.actualPnl),
        actualClosingCapital: Number(created.actualClosingCapital),
        notes: created.notes ?? null,
        executedAt: created.executedAt.toISOString(),
        linkedTrade: created.trade
          ? {
              id: created.trade.id,
              instrument: created.trade.instrument,
              market: created.trade.market,
              outcome: created.trade.outcome,
              pnl: Number(created.trade.pnl),
              date: created.trade.date.toISOString(),
              setup: created.trade.setup,
            }
          : null,
      },
    };
  } catch (err: any) {
    console.error("[recordGoalTradeStep] Error:", err);
    return {
      success: false,
      message:
        err?.code === "P2002"
          ? "This journal entry is already linked to this goal."
          : err?.message || "Failed to record trade execution.",
    };
  }
}

export async function updateGoalTradeRecord(
  recordId: string,
  input: {
    actualPnl?: number;
    notes?: string | null;
  }
): Promise<GoalActionResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  const existing = await prisma.goalTrade.findFirst({
    where: { id: recordId, userId: session.user.id },
    include: { goal: true },
  });

  if (!existing) {
    return { success: false, message: "Record not found." };
  }

  const nextPnl =
    input.actualPnl !== undefined && Number.isFinite(Number(input.actualPnl))
      ? Number(input.actualPnl)
      : Number(existing.actualPnl);

  let nextType = existing.entryType;
  let nextCounts = existing.countsAsSuccessfulStep;
  if (existing.entryType !== "MISSED") {
    if (nextPnl > 0) {
      nextType = "WIN";
      nextCounts = true;
    } else if (nextPnl < 0) {
      nextType = "LOSS";
      nextCounts = false;
    } else {
      nextType = "BREAKEVEN";
      nextCounts = false;
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.goalTrade.update({
      where: { id: existing.id },
      data: {
        actualPnl: nextPnl,
        entryType: nextType,
        countsAsSuccessfulStep: nextCounts,
        ...(input.notes !== undefined
          ? { notes: input.notes?.trim() ? input.notes.trim().slice(0, 1000) : null }
          : {}),
      },
    });
    await recalculateGoalRunningBalances(tx, existing.goalId, existing.goal.startingCapital);
  });

  revalidatePath("/goals");
  revalidatePath("/");
  return { success: true, message: "Execution record updated." };
}

export async function deleteGoalTradeRecord(recordId: string): Promise<GoalActionResult> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Unauthorized." };
  }

  const existing = await prisma.goalTrade.findFirst({
    where: { id: recordId, userId: session.user.id },
    include: { goal: true },
  });

  if (!existing) {
    return { success: false, message: "Record not found." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.goalTrade.delete({ where: { id: existing.id } });
    await recalculateGoalRunningBalances(tx, existing.goalId, existing.goal.startingCapital);
  });

  revalidatePath("/goals");
  revalidatePath("/");
  return { success: true, message: "Recorded execution removed and balances recalculated." };
}
