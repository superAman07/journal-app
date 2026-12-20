"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Target,
  Plus,
  Edit2,
  Pause,
  Play,
  Archive,
  Trash2,
  Search,
  Star,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Link2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Flag,
  Lock,
  Crown,
} from "lucide-react";
import { ProUpgradeModal } from "@/components/subscription/pro-upgrade-modal";
import {
  FREE_MAX_ACTIVE_GOALS,
  FREE_MAX_GOAL_STEPS,
} from "@/lib/config/subscription-plans";
import {
  buildGoalChecklistAndMetrics,
  formatGoalMoney,
  formatGoalCompactMoney,
  formatGoalProgressPct,
  GoalCurrency,
  GoalStatus,
  GoalStyleConfig,
  GoalTradeEntryType,
  ChecklistRowView,
} from "@/lib/utils/compounding";
import {
  createTradingGoal,
  updateTradingGoal,
  updateTradingGoalStatus,
  deleteTradingGoal,
  recordGoalTradeStep,
  deleteGoalTradeRecord,
  getUserTradingGoals,
  TradingGoalDTO,
  LinkableTradeOption,
} from "@/lib/actions/goal-actions";
import { useExchangeRate } from "@/lib/hooks/use-exchange-rate";
import {
  GoalFormModal,
  RecordStepModal,
  DeleteGoalConfirmModal,
} from "@/components/goals/goal-modals";

const PAGE_SIZE = 50;

export function TradingGoalsView({
  initialGoals,
  linkableTrades,
  isPro = true,
}: {
  initialGoals: TradingGoalDTO[];
  linkableTrades: LinkableTradeOption[];
  isPro?: boolean;
}) {
  const [proModalInfo, setProModalInfo] = useState<{
    open: boolean;
    title: string;
    description: string;
  }>({ open: false, title: "", description: "" });
  const nonArchivedGoalsCount = useMemo(
    () => initialGoals.filter((g) => g.status !== "ARCHIVED").length,
    [initialGoals]
  );
  const { rate: usdInrRate } = useExchangeRate();
  const [goals, setGoals] = useState<TradingGoalDTO[]>(initialGoals);
  const [statusFilter, setStatusFilter] = useState<"ALL" | GoalStatus>("ACTIVE");
  const [selectedGoalId, setSelectedGoalId] = useState<string>(
    initialGoals.find((g) => g.status === "ACTIVE")?.id || initialGoals[0]?.id || ""
  );

  // Checklist filters & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [rowStatusFilter, setRowStatusFilter] = useState<
    "ALL" | "PENDING" | "COMPLETED" | "MILESTONES" | "RECOVERY" | "MISSED"
  >("ALL");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [page, setPage] = useState(1);
  const [chartScope, setChartScope] = useState<"focus" | "full">("focus");
  const [chartScale, setChartScale] = useState<"auto" | "linear" | "log">("auto");

  // Modals & Notices
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<TradingGoalDTO | null>(null);
  const [recordTargetRow, setRecordTargetRow] = useState<ChecklistRowView | null>(null);
  const [goalToDelete, setGoalToDelete] = useState<TradingGoalDTO | null>(null);
  const [busyRowStep, setBusyRowStep] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const showToast = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const refreshGoalsFromServer = async (preferredId?: string) => {
    const fresh = await getUserTradingGoals();
    setGoals(fresh.goals);
    if (preferredId && fresh.goals.some((g) => g.id === preferredId)) {
      setSelectedGoalId(preferredId);
    } else if (fresh.goals.length > 0 && !fresh.goals.some((g) => g.id === selectedGoalId)) {
      setSelectedGoalId(fresh.goals[0].id);
    }
  };

  const filteredGoals = useMemo(() => {
    if (statusFilter === "ALL") return goals;
    return goals.filter((g) => g.status === statusFilter);
  }, [goals, statusFilter]);

  const activeGoal = useMemo(() => {
    return (
      goals.find((g) => g.id === selectedGoalId) ||
      filteredGoals[0] ||
      goals[0] ||
      null
    );
  }, [goals, filteredGoals, selectedGoalId]);

  const { summary, checklistRows, extraHistoricalRows } = useMemo(() => {
    if (!activeGoal) {
      return {
        summary: null,
        checklistRows: [] as ChecklistRowView[],
        extraHistoricalRows: [],
      };
    }
    return buildGoalChecklistAndMetrics(activeGoal, activeGoal.goalTrades);
  }, [activeGoal]);

  const alreadyLinkedTradeIds = useMemo(() => {
    if (!activeGoal) return new Set<string>();
    return new Set(
      activeGoal.goalTrades.map((gt) => gt.tradeId).filter((id): id is string => Boolean(id))
    );
  }, [activeGoal]);

  const filteredChecklistRows = useMemo(() => {
    let list = checklistRows;

    if (rowStatusFilter === "PENDING") {
      list = list.filter((r) => r.status === "PENDING" || r.status === "IN_PROGRESS_RECOVERY");
    } else if (rowStatusFilter === "COMPLETED") {
      list = list.filter((r) => r.status === "COMPLETED");
    } else if (rowStatusFilter === "MILESTONES") {
      list = list.filter((r) => r.isMilestone);
    } else if (rowStatusFilter === "RECOVERY") {
      list = list.filter((r) => r.attemptLogs.some((a) => a.entryType === "LOSS"));
    } else if (rowStatusFilter === "MISSED") {
      list = list.filter((r) => r.status === "MISSED");
    }

    const rMin = parseInt(rangeStart, 10);
    const rMax = parseInt(rangeEnd, 10);
    if (Number.isFinite(rMin) && rMin > 0) {
      list = list.filter((r) => r.stepNumber >= rMin);
    }
    if (Number.isFinite(rMax) && rMax > 0) {
      list = list.filter((r) => r.stepNumber <= rMax);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((r) => {
        if (String(r.stepNumber).includes(q)) return true;
        if (r.milestoneLabel?.toLowerCase().includes(q)) return true;
        return r.attemptLogs.some(
          (l) =>
            l.notes?.toLowerCase().includes(q) ||
            l.linkedTrade?.instrument?.toLowerCase().includes(q) ||
            l.linkedTrade?.setup?.toLowerCase().includes(q)
        );
      });
    }

    return list;
  }, [checklistRows, rowStatusFilter, rangeStart, rangeEnd, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredChecklistRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const startIdx = (safePage - 1) * PAGE_SIZE;
    return filteredChecklistRows.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredChecklistRows, safePage]);

  // Projected vs Actual comparison SVG points (supports Current Window Zoom + Log/Linear scale)
  const chartGeometry = useMemo(() => {
    if (!activeGoal || checklistRows.length === 0 || !summary) return null;

    const maxStep =
      chartScope === "focus"
        ? Math.min(
            checklistRows.length,
            Math.max(12, summary.successfulCompletedTrades + 10)
          )
        : checklistRows.length;

    const scopedRows = checklistRows.slice(0, maxStep);
    const sampleSteps =
      scopedRows.length <= 50
        ? scopedRows
        : scopedRows.filter(
            (_r, i) =>
              i === 0 ||
              i === scopedRows.length - 1 ||
              i % Math.ceil(scopedRows.length / 40) === 0
          );

    const completedLogs = activeGoal.goalTrades.filter(
      (gt) => gt.entryType !== "MISSED" && gt.stepNumber <= maxStep
    );

    const useLogScale =
      chartScale === "log" ||
      (chartScale === "auto" &&
        chartScope === "full" &&
        activeGoal.compoundingEnabled &&
        activeGoal.targetCapital / Math.max(1, activeGoal.startingCapital) >= 10);

    const transformVal = (v: number) =>
      useLogScale ? Math.log10(Math.max(1, v)) : v;

    const rawVals = [
      activeGoal.startingCapital,
      ...sampleSteps.map((s) => s.plannedEndingCapital),
      ...completedLogs.map((gt) => gt.actualClosingCapital),
      ...(chartScope === "full" ? [activeGoal.targetCapital] : []),
    ];

    const transformed = rawVals.map(transformVal);
    const minT = Math.min(...transformed);
    const maxT = Math.max(...transformed);
    const range = maxT - minT || 1;
    const W = 560;
    const H = 140;
    const padX = 16;
    const padY = 16;

    const toY = (v: number) =>
      H - padY - ((transformVal(v) - minT) / range) * (H - padY * 2);

    const totalXSpan = Math.max(1, maxStep);
    const plannedPts = [
      { x: padX, y: toY(activeGoal.startingCapital) },
      ...sampleSteps.map((s) => ({
        x: padX + (s.stepNumber / totalXSpan) * (W - padX * 2),
        y: toY(s.plannedEndingCapital),
      })),
    ];
    const plannedPath = plannedPts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    const actualPts = [
      {
        x: padX,
        y: toY(activeGoal.startingCapital),
        step: 0,
        val: activeGoal.startingCapital,
      },
      ...completedLogs.map((gt, idx) => ({
        x: padX + (Math.min(gt.stepNumber || idx + 1, totalXSpan) / totalXSpan) * (W - padX * 2),
        y: toY(gt.actualClosingCapital),
        step: gt.stepNumber,
        val: gt.actualClosingCapital,
      })),
    ];
    const actualPath = actualPts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    const windowMaxCap = Math.max(...rawVals);
    return {
      W,
      H,
      plannedPath,
      actualPath,
      actualPts,
      maxStep,
      useLogScale,
      windowMinCap: Math.min(...rawVals),
      windowMaxCap,
    };
  }, [activeGoal, checklistRows, summary, chartScope, chartScale]);

  const handleCreateOrEdit = async (payload: {
    name: string;
    description: string;
    startingCapital: number;
    targetCapital: number;
    profitPercent: number;
    compoundingEnabled: boolean;
    currency: GoalCurrency;
    milestoneInterval: number;
    customStyleJson: GoalStyleConfig;
    deadline: string | null;
  }) => {
    if (editingGoal) {
      const res = await updateTradingGoal(editingGoal.id, payload);
      if (res.success && res.data) {
        await refreshGoalsFromServer(res.data.id);
        showToast("success", res.message);
      }
      return { success: res.success, message: res.message };
    }
    const res = await createTradingGoal(payload);
    if (res.success && res.data) {
      setStatusFilter("ACTIVE");
      await refreshGoalsFromServer(res.data.id);
      showToast("success", res.message);
    }
    return { success: res.success, message: res.message };
  };

  const handleQuickComplete = async (row: ChecklistRowView) => {
    if (!activeGoal) return;
    setBusyRowStep(row.stepNumber);
    try {
      const res = await recordGoalTradeStep({
        goalId: activeGoal.id,
        stepNumber: row.stepNumber,
        entryType: "WIN",
        actualPnl: row.expectedProfit,
        notes: "Completed at planned target return",
        usdInrRate,
      });
      if (!res.success) {
        showToast("error", res.message);
      } else {
        await refreshGoalsFromServer(activeGoal.id);
        showToast("success", res.message);
      }
    } finally {
      setBusyRowStep(null);
    }
  };

  const handleUndoRecord = async (recordId: string) => {
    if (!activeGoal) return;
    const res = await deleteGoalTradeRecord(recordId);
    if (!res.success) {
      showToast("error", res.message);
    } else {
      await refreshGoalsFromServer(activeGoal.id);
      showToast("success", res.message);
    }
  };

  const handleStatusChange = async (goal: TradingGoalDTO, status: GoalStatus) => {
    const res = await updateTradingGoalStatus(goal.id, status);
    if (res.success) {
      await refreshGoalsFromServer(goal.id);
      showToast("success", res.message);
    } else {
      showToast("error", res.message);
    }
  };

  const themeAccent = activeGoal?.customStyleJson?.accentTheme || "accent";
  const topBarAccentClass =
    themeAccent === "profit"
      ? "border-t-2 border-t-profit"
      : themeAccent === "ai"
      ? "border-t-2 border-t-ai"
      : themeAccent === "warn"
      ? "border-t-2 border-t-warn"
      : "border-t-2 border-t-accent";

  return (
    <div className="space-y-5 w-full max-w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-clean flex items-center gap-2 tracking-tight">
            <Target className="h-5 w-5 text-accent shrink-0" />
            <span>Trading Goals &amp; Compounding Tracker</span>
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Dynamic trade-by-trade compounding plans reconciled with your real executed trades &amp; journal entries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!isPro && goals.filter((g) => g.status !== "ARCHIVED").length >= FREE_MAX_ACTIVE_GOALS) {
              setProModalInfo({
                open: true,
                title: "Unlimited Compounding Goals",
                description:
                  "Free plan allows 1 active compounding goal. Upgrade to Pro (₹99/mo) to run unlimited parallel compounding goals.",
              });
              return;
            }
            setEditingGoal(null);
            setShowGoalModal(true);
          }}
          className="btn-primary text-xs cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" /> New Compounding Goal
        </button>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === "success"
              ? "bg-profit/15 border-profit/35 text-profit"
              : "bg-loss/15 border-loss/35 text-loss"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Goal Status Filter & Goal Selector */}
      {goals.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-surface border border-border-solid rounded-xl overflow-x-auto no-scrollbar max-w-full">
              {(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED", "ALL"] as const).map((st) => {
                const count =
                  st === "ALL" ? goals.length : goals.filter((g) => g.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      statusFilter === st
                        ? "bg-accent text-white shadow-xs"
                        : "text-muted hover:text-clean"
                    }`}
                  >
                    {st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {filteredGoals.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {filteredGoals.map((g) => {
                const isSelected = activeGoal?.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSelectedGoalId(g.id);
                      setPage(1);
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-left transition-all cursor-pointer shrink-0 min-w-44 ${
                      isSelected
                        ? "bg-accent/15 border-accent text-clean shadow-xs"
                        : "bg-card border-border-solid text-muted hover:border-border-hover hover:text-clean"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="truncate max-w-36">{g.name}</span>
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-surface border border-border-solid">
                        {g.profitPercent}%
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-dim mt-0.5">
                      {formatGoalCompactMoney(g.startingCapital, g.currency)} →{" "}
                      {formatGoalCompactMoney(g.targetCapital, g.currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {goals.length === 0 || !activeGoal || !summary ? (
        <div className="card p-8 sm:p-12 text-center space-y-4 rounded-2xl border border-border-solid bg-card">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
            <Target className="h-6 w-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-bold text-clean">
              {goals.length === 0 ? "Create Your First Compounding Goal" : "No Goals in This Filter"}
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Set your starting capital, target capital, and expected return per successful trade (for example ₹15,000 → ₹1 Crore at 5%). We calculate all steps automatically and track real execution alongside your plan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingGoal(null);
              setShowGoalModal(true);
            }}
            className="btn-primary text-xs cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4" /> Create Compounding Goal
          </button>
        </div>
      ) : (
        <>
          {/* Goal Dashboard */}
          <div className={`card p-4 sm:p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4 ${topBarAccentClass}`}>
            {/* Top Bar */}
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base sm:text-lg font-extrabold text-clean truncate">
                    {activeGoal.name}
                  </h2>
                  <span
                    className={`badge text-[10px] font-bold ${
                      activeGoal.status === "ACTIVE"
                        ? "badge-profit"
                        : activeGoal.status === "PAUSED"
                        ? "badge-warn"
                        : activeGoal.status === "COMPLETED"
                        ? "badge-ai"
                        : "badge-neutral"
                    }`}
                  >
                    {activeGoal.status}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-surface border border-border-solid text-soft">
                    {activeGoal.compoundingEnabled
                      ? `Compounding ${activeGoal.profitPercent}% / trade`
                      : `Linear ${activeGoal.profitPercent}% / trade`}
                  </span>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                      summary.aheadBehindPlanDelta >= 0
                        ? "bg-profit/10 text-profit border-profit/30"
                        : "bg-loss/10 text-loss border-loss/30"
                    }`}
                  >
                    {summary.aheadBehindPlanDelta >= 0 ? "Ahead of Plan " : "Behind Plan "}
                    {summary.aheadBehindPlanDelta >= 0 ? "+" : ""}
                    {formatGoalMoney(summary.aheadBehindPlanDelta, activeGoal.currency)}
                  </span>
                </div>
                {activeGoal.description && (
                  <p className="text-xs text-muted">{activeGoal.description}</p>
                )}
              </div>

              {/* Management Actions */}
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoal(activeGoal);
                    setShowGoalModal(true);
                  }}
                  className="btn-secondary text-[11px] py-1.5! px-2.5! cursor-pointer flex items-center gap-1"
                >
                  <Edit2 className="h-3 w-3" /> Edit
                </button>
                {activeGoal.status === "ACTIVE" ? (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(activeGoal, "PAUSED")}
                    className="btn-secondary text-[11px] py-1.5! px-2.5! cursor-pointer flex items-center gap-1"
                  >
                    <Pause className="h-3 w-3" /> Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(activeGoal, "ACTIVE")}
                    className="btn-secondary text-[11px] py-1.5! px-2.5! cursor-pointer flex items-center gap-1 text-profit"
                  >
                    <Play className="h-3 w-3" /> Resume
                  </button>
                )}
                {activeGoal.status !== "ARCHIVED" && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange(activeGoal, "ARCHIVED")}
                    className="btn-secondary text-[11px] py-1.5! px-2.5! cursor-pointer flex items-center gap-1"
                  >
                    <Archive className="h-3 w-3" /> Archive
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGoalToDelete(activeGoal)}
                  className="btn-secondary text-[11px] py-1.5! px-2.5! cursor-pointer flex items-center gap-1 text-loss border-loss/30 hover:bg-loss/10"
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </div>
            </div>

            {/* Dual Progress Bars: Compounding Pace + Exact Rupee Capital Progress */}
            <div className="p-3.5 rounded-xl bg-surface border border-border-solid space-y-3">
              {/* Bar 1: Compounding Pace / Steps Completed */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-clean">
                    {activeGoal.compoundingEnabled ? "Compounding Progress" : "Goal Step Progress"}:{" "}
                    <strong className="font-mono text-profit">
                      {formatGoalProgressPct(
                        activeGoal.compoundingEnabled
                          ? summary.compoundingProgressPercent
                          : summary.stepProgressPercent
                      )}
                    </strong>
                    <span className="text-[11px] font-mono text-muted ml-1.5">
                      ({summary.successfulCompletedTrades} / {summary.requiredTrades} wins)
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    Distance to target:{" "}
                    <strong className="text-clean">
                      {formatGoalMoney(summary.distanceFromTarget, activeGoal.currency)}
                    </strong>
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-accent to-profit rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        (activeGoal.compoundingEnabled
                          ? summary.compoundingProgressPercent
                          : summary.stepProgressPercent) > 0
                          ? `max(6px, ${(
                              activeGoal.compoundingEnabled
                                ? summary.compoundingProgressPercent
                                : summary.stepProgressPercent
                            ).toFixed(2)}%)`
                          : "0%"
                      }`,
                    }}
                  />
                </div>
              </div>

              {/* Bar 2: Nominal Rupee / Dollar Capital Progress */}
              <div className="space-y-1 pt-2 border-t border-border/30">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-muted">
                    Nominal Capital Progress:{" "}
                    <strong className="text-soft">
                      {formatGoalProgressPct(summary.overallProgressPercent)}
                    </strong>{" "}
                    <span className="text-dim">
                      (+{formatGoalMoney(Math.max(0, summary.currentActualCapital - summary.startingCapital), activeGoal.currency)} /{" "}
                      {formatGoalCompactMoney(summary.targetCapital - summary.startingCapital, activeGoal.currency)} target gain)
                    </span>
                  </span>
                  {summary.lossesLoggedCount > 0 && (
                    <span className="text-loss">
                      {summary.lossesLoggedCount} losing attempt(s) logged
                    </span>
                  )}
                </div>
                <div className="w-full h-1.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    className="h-full bg-ai rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        summary.overallProgressPercent > 0
                          ? `max(5px, ${summary.overallProgressPercent.toFixed(3)}%)`
                          : "0%"
                      }`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Key KPI Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <GoalStatCard
                label="Starting Capital"
                value={formatGoalMoney(summary.startingCapital, activeGoal.currency)}
                sub="Initial base"
              />
              <GoalStatCard
                label="Current Actual Capital"
                value={formatGoalMoney(summary.currentActualCapital, activeGoal.currency)}
                sub={
                  summary.aheadBehindPlanDelta >= 0
                    ? `+${formatGoalCompactMoney(summary.aheadBehindPlanDelta, activeGoal.currency)} vs plan`
                    : `${formatGoalCompactMoney(summary.aheadBehindPlanDelta, activeGoal.currency)} vs plan`
                }
                valueClass={
                  summary.currentActualCapital >= summary.startingCapital
                    ? "text-profit"
                    : "text-loss"
                }
              />
              <GoalStatCard
                label="Target Capital"
                value={formatGoalCompactMoney(summary.targetCapital, activeGoal.currency)}
                sub={`Proj end: ${formatGoalCompactMoney(summary.projectedFinalCapital, activeGoal.currency)}`}
                valueClass="text-accent"
              />
              <GoalStatCard
                label="Total Actual P&L"
                value={`${summary.totalActualPnl >= 0 ? "+" : ""}${formatGoalMoney(
                  summary.totalActualPnl,
                  activeGoal.currency
                )}`}
                sub={`Target / win: ${activeGoal.profitPercent}%`}
                valueClass={summary.totalActualPnl >= 0 ? "text-profit" : "text-loss"}
              />
              <GoalStatCard
                label="Completed / Remaining"
                value={`${summary.successfulCompletedTrades} / ${summary.remainingPlannedTrades}`}
                sub={`of ${summary.requiredTrades} required`}
              />
              <GoalStatCard
                label="Next Milestone"
                value={
                  summary.nextMilestoneStep
                    ? `Trade #${summary.nextMilestoneStep.stepNumber}`
                    : "All Done"
                }
                sub={
                  summary.nextMilestoneStep
                    ? formatGoalCompactMoney(
                        summary.nextMilestoneStep.plannedEndingCapital,
                        activeGoal.currency
                      )
                    : "Target reached"
                }
                valueClass="text-ai"
              />
            </div>

            {/* Projected vs Actual Comparison Curve */}
            {chartGeometry && (
              <div className="p-3 rounded-xl bg-surface/70 border border-border-solid space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-clean">
                      Projected Plan vs. Actual Capital
                    </span>
                    <span className="text-[10px] font-mono text-dim">
                      (Steps 0–{chartGeometry.maxStep}
                      {chartGeometry.useLogScale ? " · Log Scale" : ""})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-card border border-border-solid text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setChartScope("focus")}
                        className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                          chartScope === "focus"
                            ? "bg-accent text-white"
                            : "text-muted hover:text-clean"
                        }`}
                      >
                        Current Zoom
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartScope("full")}
                        className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                          chartScope === "full"
                            ? "bg-accent text-white"
                            : "text-muted hover:text-clean"
                        }`}
                      >
                        Full Plan (1→{summary.requiredTrades})
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setChartScale(chartGeometry.useLogScale ? "linear" : "log")
                      }
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-mono font-semibold cursor-pointer ${
                        chartGeometry.useLogScale
                          ? "bg-ai/15 border-ai/35 text-ai"
                          : "bg-card border-border-solid text-muted hover:text-clean"
                      }`}
                    >
                      {chartGeometry.useLogScale ? "Log Scale" : "Linear"}
                    </button>

                    <div className="flex items-center gap-2.5 font-mono text-[10px]">
                      <span className="flex items-center gap-1 text-ai">
                        <span className="w-3 border-t-2 border-dashed border-ai" /> Planned
                      </span>
                      <span className="flex items-center gap-1 text-profit">
                        <span className="w-3 border-t-2 border-profit" /> Actual
                      </span>
                    </div>
                  </div>
                </div>
                <div className="w-full h-36 relative">
                  <svg
                    viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible"
                  >
                    <path
                      d={chartGeometry.plannedPath}
                      fill="none"
                      stroke="#a855f7"
                      strokeWidth="1.8"
                      strokeDasharray="4 4"
                      strokeOpacity="0.75"
                    />
                    <path
                      d={chartGeometry.actualPath}
                      fill="none"
                      stroke="#0bd07f"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                    {chartGeometry.actualPts.map((pt, idx) => (
                      <circle
                        key={`apt-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={idx === chartGeometry.actualPts.length - 1 ? 4.5 : 3}
                        fill="#0bd07f"
                        stroke="rgba(15,23,42,0.8)"
                        strokeWidth="1"
                      />
                    ))}
                  </svg>
                  <div className="pointer-events-none absolute top-1 left-2 text-[9px] font-mono text-dim">
                    {formatGoalCompactMoney(chartGeometry.windowMaxCap, activeGoal.currency)}
                  </div>
                  <div className="pointer-events-none absolute bottom-1 left-2 text-[9px] font-mono text-dim">
                    {formatGoalCompactMoney(chartGeometry.windowMinCap, activeGoal.currency)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Checklist Controls: Search, Lower-Upper Step Range, Status Chips */}
          <div className="card p-4 rounded-2xl border border-border-solid bg-card space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative flex-1 min-w-48 sm:w-64">
                  <Search className="h-3.5 w-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search trade #, instrument, or note..."
                    className="input-field w-full pl-8 py-1.5 text-xs"
                  />
                </div>

                {/* Custom Step Range Filter (e.g. 1 -> 40 or 95 -> 134) */}
                <div className="flex items-center gap-1.5 bg-surface border border-border-solid rounded-xl px-2.5 py-1 text-[11px]">
                  <SlidersHorizontal className="h-3 w-3 text-accent shrink-0" />
                  <span className="text-dim font-mono">Range:</span>
                  <input
                    type="number"
                    min="1"
                    placeholder="From"
                    value={rangeStart}
                    onChange={(e) => {
                      setRangeStart(e.target.value);
                      setPage(1);
                    }}
                    className="w-14 bg-transparent text-clean font-mono outline-none border-b border-border/50 text-center"
                  />
                  <span className="text-dim">–</span>
                  <input
                    type="number"
                    min="1"
                    placeholder="To"
                    value={rangeEnd}
                    onChange={(e) => {
                      setRangeEnd(e.target.value);
                      setPage(1);
                    }}
                    className="w-14 bg-transparent text-clean font-mono outline-none border-b border-border/50 text-center"
                  />
                  {(rangeStart || rangeEnd) && (
                    <button
                      type="button"
                      onClick={() => {
                        setRangeStart("");
                        setRangeEnd("");
                        setPage(1);
                      }}
                      className="text-[10px] text-accent hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                {(
                  [
                    { id: "ALL", label: "All Rows" },
                    { id: "PENDING", label: "Pending" },
                    { id: "COMPLETED", label: "Completed" },
                    { id: "MILESTONES", label: "Milestones" },
                    { id: "RECOVERY", label: "With Losses" },
                    { id: "MISSED", label: "Missed" },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setRowStatusFilter(chip.id);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer border transition-all ${
                      rowStatusFilter === chip.id
                        ? "bg-accent text-white border-accent"
                        : "bg-surface text-muted border-border-solid hover:text-clean"
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Milestone Jump Chips */}
            {summary.nextPendingStep && (
              <div className="flex items-center gap-2 flex-wrap text-[11px] pt-1 border-t border-border/30">
                <span className="text-dim font-mono flex items-center gap-1">
                  <Flag className="h-3 w-3 text-accent" /> Quick Jump:
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const s = summary.nextPendingStep!.stepNumber;
                    setRowStatusFilter("ALL");
                    setRangeStart(String(s));
                    setRangeEnd(String(Math.min(summary.requiredTrades, s + 19)));
                    setPage(1);
                  }}
                  className="px-2 py-0.5 rounded-md bg-accent/15 text-accent font-mono font-semibold hover:bg-accent/25 cursor-pointer"
                >
                  Next 20 (#{summary.nextPendingStep.stepNumber}–
                  {Math.min(summary.requiredTrades, summary.nextPendingStep.stepNumber + 19)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRowStatusFilter("MILESTONES");
                    setRangeStart("");
                    setRangeEnd("");
                    setPage(1);
                  }}
                  className="px-2 py-0.5 rounded-md bg-ai/15 text-ai font-mono font-semibold hover:bg-ai/25 cursor-pointer"
                >
                  View Milestones
                </button>
                {(rowStatusFilter !== "ALL" || rangeStart || rangeEnd || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setRowStatusFilter("ALL");
                      setRangeStart("");
                      setRangeEnd("");
                      setSearchQuery("");
                      setPage(1);
                    }}
                    className="px-2 py-0.5 rounded-md bg-surface text-muted hover:text-clean border border-border-solid font-mono cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}

            {summary.isScheduleTruncated && (
              <div className="p-2.5 rounded-xl bg-warn/10 border border-warn/30 text-[11px] text-warn">
                Showing first {checklistRows.length.toLocaleString()} steps of{" "}
                {summary.requiredTrades.toLocaleString()} total theoretical steps to keep performance smooth.
              </div>
            )}

            {/* Desktop Table Checklist */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-dim text-[10px] uppercase tracking-wider border-b border-border-solid">
                    <th className="py-2.5 pr-3">Trade</th>
                    <th className="py-2.5 pr-3 text-right">Planned Start</th>
                    <th className="py-2.5 pr-3 text-right">
                      Expected ({activeGoal.profitPercent}%)
                    </th>
                    <th className="py-2.5 pr-3 text-right">Planned End</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 pr-3 text-right">Actual Result</th>
                    <th className="py-2.5 pr-3">Journal &amp; Notes</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/25">
                  {pagedRows.map((row) => {
                    const isCompleted = row.status === "COMPLETED";
                    const isMissed = row.status === "MISSED";
                    const isRecovery = row.status === "IN_PROGRESS_RECOVERY";
                    return (
                      <tr
                        key={row.stepNumber}
                        className={`transition-colors hover:bg-elevated/35 ${
                          row.isMilestone ? "bg-ai/5" : ""
                        } ${isCompleted ? "opacity-90" : ""}`}
                      >
                        <td className="py-3 pr-3 font-mono font-bold text-clean whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>#{row.stepNumber}</span>
                            {row.isMilestone && (
                              <span
                                title={row.milestoneLabel || "Milestone"}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-ai/15 text-ai text-[9px] font-bold"
                              >
                                <Star className="h-2.5 w-2.5 fill-current" />
                                {row.stepNumber === summary.requiredTrades ? "TARGET" : "M"}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-right font-mono text-soft whitespace-nowrap">
                          {formatGoalMoney(row.plannedStartingCapital, activeGoal.currency)}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono text-profit whitespace-nowrap">
                          +{formatGoalMoney(row.expectedProfit, activeGoal.currency)}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono font-semibold text-clean whitespace-nowrap">
                          {formatGoalMoney(row.plannedEndingCapital, activeGoal.currency)}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {isCompleted ? (
                            <span className="badge badge-profit text-[10px]">Completed</span>
                          ) : isMissed ? (
                            <span className="badge badge-warn text-[10px]">Missed</span>
                          ) : isRecovery ? (
                            <span className="badge badge-loss text-[10px]">Loss / Open</span>
                          ) : (
                            <span className="badge badge-neutral text-[10px]">Pending</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono whitespace-nowrap">
                          {row.completedRecord ? (
                            <div>
                              <div className="font-bold text-profit">
                                +{formatGoalMoney(row.completedRecord.actualPnl, activeGoal.currency)}
                              </div>
                              <div className="text-[10px] text-soft">
                                Bal: {formatGoalMoney(row.completedRecord.actualClosingCapital, activeGoal.currency)}
                              </div>
                              {row.aheadBehindDelta !== null && (
                                <div
                                  className={`text-[9px] font-bold ${
                                    row.aheadBehindDelta >= 0 ? "text-profit" : "text-loss"
                                  }`}
                                >
                                  {row.aheadBehindDelta >= 0 ? "Ahead +" : "Behind "}
                                  {formatGoalMoney(row.aheadBehindDelta, activeGoal.currency)}
                                </div>
                              )}
                            </div>
                          ) : row.attemptLogs.length > 0 ? (
                            <div className="space-y-0.5">
                              {row.attemptLogs.map((att) => (
                                <div key={att.id} className="text-[10px] text-loss">
                                  {att.entryType}: {formatGoalMoney(att.actualPnl, activeGoal.currency)}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-dim">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-3 max-w-52">
                          {row.attemptLogs.length > 0 ? (
                            <div className="space-y-1">
                              {row.attemptLogs.map((att) => (
                                <div key={att.id} className="text-[11px] flex items-center justify-between gap-1.5">
                                  <div className="min-w-0 truncate">
                                    {att.linkedTrade ? (
                                      <Link
                                        href="/trades"
                                        className="text-accent hover:underline font-mono inline-flex items-center gap-1"
                                      >
                                        <Link2 className="h-3 w-3 shrink-0" />
                                        {att.linkedTrade.instrument}
                                      </Link>
                                    ) : (
                                      <span className="text-soft">{att.notes || att.entryType}</span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleUndoRecord(att.id)}
                                    title="Remove this recorded execution"
                                    className="text-dim hover:text-loss p-0.5 cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] text-dim">Not executed yet</span>
                          )}
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          {!isCompleted && !isMissed && (
                            !isPro && row.stepNumber > FREE_MAX_GOAL_STEPS ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setProModalInfo({
                                    open: true,
                                    title: `Unlock Step #${row.stepNumber} & Full 1→${summary.requiredTrades} Checklist`,
                                    description: `Free plan lets you inspect the full plan and log steps 1–${FREE_MAX_GOAL_STEPS}. Upgrade to Pro to record and track all ${summary.requiredTrades} steps to your target!`,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-[11px] font-semibold cursor-pointer"
                              >
                                <Lock className="h-3 w-3" /> Pro
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setRecordTargetRow(row)}
                                  className="px-2 py-1 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-[11px] font-semibold cursor-pointer"
                                >
                                  Log / Link
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickComplete(row)}
                                  disabled={busyRowStep === row.stepNumber}
                                  title={`Quick complete at +${activeGoal.profitPercent}%`}
                                  className="px-2 py-1 rounded-lg bg-profit/15 hover:bg-profit/25 text-profit text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  {busyRowStep === row.stepNumber ? "..." : "✓ Plan"}
                                </button>
                              </div>
                            )
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Checklist */}
            <div className="md:hidden space-y-2">
              {pagedRows.map((row) => {
                const isCompleted = row.status === "COMPLETED";
                const isMissed = row.status === "MISSED";
                const isRecovery = row.status === "IN_PROGRESS_RECOVERY";
                return (
                  <div
                    key={row.stepNumber}
                    className={`p-3 rounded-xl border space-y-2 ${
                      row.isMilestone
                        ? "bg-ai/5 border-ai/30"
                        : "bg-surface border-border-solid"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-mono font-bold text-xs text-clean">
                        <span>Trade #{row.stepNumber}</span>
                        {row.isMilestone && (
                          <span className="px-1.5 py-0.2 rounded bg-ai/15 text-ai text-[9px]">
                            ★ {row.stepNumber === summary.requiredTrades ? "Target" : "Milestone"}
                          </span>
                        )}
                      </div>
                      {isCompleted ? (
                        <span className="badge badge-profit text-[10px]">Completed</span>
                      ) : isMissed ? (
                        <span className="badge badge-warn text-[10px]">Missed</span>
                      ) : isRecovery ? (
                        <span className="badge badge-loss text-[10px]">Loss / Open</span>
                      ) : (
                        <span className="badge badge-neutral text-[10px]">Pending</span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                      <div>
                        <span className="text-dim block">Start</span>
                        <span className="text-soft font-semibold">
                          {formatGoalMoney(row.plannedStartingCapital, activeGoal.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-dim block">+{activeGoal.profitPercent}%</span>
                        <span className="text-profit font-semibold">
                          +{formatGoalMoney(row.expectedProfit, activeGoal.currency)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-dim block">Target End</span>
                        <span className="text-clean font-bold">
                          {formatGoalMoney(row.plannedEndingCapital, activeGoal.currency)}
                        </span>
                      </div>
                    </div>

                    {row.attemptLogs.length > 0 && (
                      <div className="pt-1.5 border-t border-border/30 space-y-1 text-[11px]">
                        {row.attemptLogs.map((att) => (
                          <div key={att.id} className="flex items-center justify-between gap-2">
                            <span className="font-mono text-soft truncate">
                              {att.entryType}:{" "}
                              <strong className={att.actualPnl >= 0 ? "text-profit" : "text-loss"}>
                                {att.actualPnl >= 0 ? "+" : ""}
                                {formatGoalMoney(att.actualPnl, activeGoal.currency)}
                              </strong>{" "}
                              {att.linkedTrade ? `(${att.linkedTrade.instrument})` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUndoRecord(att.id)}
                              className="text-dim hover:text-loss p-1 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {!isCompleted && !isMissed && (
                      !isPro && row.stepNumber > FREE_MAX_GOAL_STEPS ? (
                        <button
                          type="button"
                          onClick={() =>
                            setProModalInfo({
                              open: true,
                              title: `Unlock Step #${row.stepNumber} & Full Checklist`,
                              description: `Free plan supports steps 1–${FREE_MAX_GOAL_STEPS}. Upgrade to Pro to track steps beyond #15.`,
                            })
                          }
                          className="w-full py-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>Unlock Step #{row.stepNumber} with Pro</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setRecordTargetRow(row)}
                            className="flex-1 py-1.5 rounded-lg bg-accent/15 text-accent text-[11px] font-bold cursor-pointer"
                          >
                            Log / Link Trade
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickComplete(row)}
                            disabled={busyRowStep === row.stepNumber}
                            className="px-3 py-1.5 rounded-lg bg-profit/15 text-profit text-[11px] font-bold cursor-pointer"
                          >
                            ✓ Plan
                          </button>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>

            {filteredChecklistRows.length === 0 && (
              <div className="text-center py-8 text-xs text-muted">
                No steps match the current filter or range.
              </div>
            )}

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-3 border-t border-border/30 text-xs">
                <span className="text-muted font-mono text-[11px]">
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filteredChecklistRows.length)} of{" "}
                  {filteredChecklistRows.length} rows
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="btn-secondary py-1! px-2.5! text-xs cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono text-[11px] text-clean px-2">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="btn-secondary py-1! px-2.5! text-xs cursor-pointer disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Historical Records Preserved Above New Target Length (if edited down) */}
          {extraHistoricalRows.length > 0 && (
            <div className="card p-4 rounded-2xl border border-border-solid bg-card space-y-2">
              <h3 className="text-xs font-bold text-clean">
                Preserved Historical Executions Beyond Current Plan Length ({extraHistoricalRows.length})
              </h3>
              <div className="space-y-1.5">
                {extraHistoricalRows.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-2.5 rounded-xl bg-surface border border-border/40 flex items-center justify-between text-xs font-mono"
                  >
                    <span>
                      Historical Step #{rec.stepNumber} · {rec.entryType}{" "}
                      {rec.linkedTrade ? `(${rec.linkedTrade.instrument})` : ""}
                    </span>
                    <span className={rec.actualPnl >= 0 ? "text-profit font-bold" : "text-loss font-bold"}>
                      {rec.actualPnl >= 0 ? "+" : ""}
                      {formatGoalMoney(rec.actualPnl, activeGoal.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <GoalFormModal
        isOpen={showGoalModal}
        onClose={() => {
          setShowGoalModal(false);
          setEditingGoal(null);
        }}
        editingGoal={editingGoal}
        onSubmit={handleCreateOrEdit}
      />

      {activeGoal && summary && (
        <RecordStepModal
          isOpen={Boolean(recordTargetRow)}
          onClose={() => setRecordTargetRow(null)}
          goal={activeGoal}
          row={recordTargetRow}
          currentActualCapital={summary.currentActualCapital}
          linkableTrades={linkableTrades}
          alreadyLinkedTradeIds={alreadyLinkedTradeIds}
          usdInrRate={usdInrRate}
          onRecord={async (payload) => {
            const res = await recordGoalTradeStep(payload);
            if (res.success) {
              await refreshGoalsFromServer(activeGoal.id);
              showToast("success", res.message);
            }
            return { success: res.success, message: res.message };
          }}
        />
      )}

      <DeleteGoalConfirmModal
        isOpen={Boolean(goalToDelete)}
        onClose={() => setGoalToDelete(null)}
        goalName={goalToDelete?.name || ""}
        onConfirm={async () => {
          if (!goalToDelete) return;
          const res = await deleteTradingGoal(goalToDelete.id);
          if (res.success) {
            await refreshGoalsFromServer();
            showToast("success", res.message);
          } else {
            showToast("error", res.message);
          }
        }}
      />

      <ProUpgradeModal
        open={proModalInfo.open}
        onClose={() => setProModalInfo((p) => ({ ...p, open: false }))}
        title={proModalInfo.title}
        description={proModalInfo.description}
      />
    </div>
  );
}

function GoalStatCard({
  label,
  value,
  sub,
  valueClass = "text-clean",
}: {
  label: string;
  value: string;
  sub: string;
  valueClass?: string;
}) {
  return (
    <div className="p-3 rounded-xl bg-surface border border-border-solid space-y-0.5 min-w-0">
      <div className="text-[10px] font-bold uppercase tracking-wider text-dim truncate">
        {label}
      </div>
      <div className={`text-sm sm:text-base font-mono font-black truncate ${valueClass}`}>
        {value}
      </div>
      <div className="text-[10px] text-muted font-mono truncate">{sub}</div>
    </div>
  );
}
