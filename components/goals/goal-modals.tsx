"use client";

import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Target,
  Calculator,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Link2,
  TrendingUp,
  TrendingDown,
  Minus,
  Trash2,
  Palette,
} from "lucide-react";
import {
  calculateRequiredTrades,
  generateCompoundingSchedule,
  formatGoalMoney,
  validateGoalParameters,
  GoalCurrency,
  GoalStyleConfig,
  GoalTradeEntryType,
  ChecklistRowView,
} from "@/lib/utils/compounding";
import type {
  TradingGoalDTO,
  LinkableTradeOption,
} from "@/lib/actions/goal-actions";

interface GoalFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingGoal?: TradingGoalDTO | null;
  onSubmit: (payload: {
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
  }) => Promise<{ success: boolean; message: string }>;
}

const PRESET_TEMPLATES = [
  {
    label: "₹15K → ₹1 Cr (5%)",
    name: "₹15K to ₹1 Crore",
    start: "15000",
    target: "10000000",
    pct: "5",
    currency: "INR" as GoalCurrency,
    compounding: true,
  },
  {
    label: "₹50K → ₹5 L (3%)",
    name: "₹50K to ₹5 Lakh",
    start: "50000",
    target: "500000",
    pct: "3",
    currency: "INR" as GoalCurrency,
    compounding: true,
  },
  {
    label: "$1K → $100K (4%)",
    name: "$1K to $100K Challenge",
    start: "1000",
    target: "100000",
    pct: "4",
    currency: "USD" as GoalCurrency,
    compounding: true,
  },
];

export function GoalFormModal({
  isOpen,
  onClose,
  editingGoal,
  onSubmit,
}: GoalFormModalProps) {
  const [name, setName] = useState("₹15K to ₹1 Crore");
  const [description, setDescription] = useState("");
  const [startingCapital, setStartingCapital] = useState("15000");
  const [targetCapital, setTargetCapital] = useState("10000000");
  const [profitPercent, setProfitPercent] = useState("5");
  const [compoundingEnabled, setCompoundingEnabled] = useState(true);
  const [currency, setCurrency] = useState<GoalCurrency>("INR");
  const [milestoneInterval, setMilestoneInterval] = useState("10");
  const [customMilestonesText, setCustomMilestonesText] = useState("40, 100, 134");
  const [accentTheme, setAccentTheme] = useState<GoalStyleConfig["accentTheme"]>("accent");
  const [defaultViewMode, setDefaultViewMode] =
    useState<GoalStyleConfig["defaultViewMode"]>("compact");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    if (editingGoal) {
      setName(editingGoal.name);
      setDescription(editingGoal.description || "");
      setStartingCapital(String(editingGoal.startingCapital));
      setTargetCapital(String(editingGoal.targetCapital));
      setProfitPercent(String(editingGoal.profitPercent));
      setCompoundingEnabled(editingGoal.compoundingEnabled);
      setCurrency(editingGoal.currency);
      setMilestoneInterval(String(editingGoal.milestoneInterval || 10));
      setCustomMilestonesText(
        (editingGoal.customStyleJson?.customMilestones || []).join(", ")
      );
      setAccentTheme(editingGoal.customStyleJson?.accentTheme || "accent");
      setDefaultViewMode(editingGoal.customStyleJson?.defaultViewMode || "compact");
      setDeadline(editingGoal.deadline ? editingGoal.deadline.split("T")[0] : "");
    } else {
      setName("₹15K to ₹1 Crore");
      setDescription("");
      setStartingCapital("15000");
      setTargetCapital("10000000");
      setProfitPercent("5");
      setCompoundingEnabled(true);
      setCurrency("INR");
      setMilestoneInterval("10");
      setCustomMilestonesText("40, 100, 134");
      setAccentTheme("accent");
      setDefaultViewMode("compact");
      setDeadline("");
    }
  }, [isOpen, editingGoal]);

  const parsedPreview = useMemo(() => {
    const startNum = parseFloat(startingCapital);
    const targetNum = parseFloat(targetCapital);
    const pctNum = parseFloat(profitPercent);
    const intervalNum = parseInt(milestoneInterval || "10", 10);

    const check = validateGoalParameters({
      name: name || "Preview",
      startingCapital: startNum,
      targetCapital: targetNum,
      profitPercent: pctNum,
      compoundingEnabled,
      milestoneInterval: Number.isFinite(intervalNum) ? intervalNum : 10,
    });

    if (!check.valid) {
      return { valid: false as const, error: check.error, requiredTrades: 0, sampleRows: [] as any[] };
    }

    const req = calculateRequiredTrades({
      startingCapital: startNum,
      targetCapital: targetNum,
      profitPercent: pctNum,
      compoundingEnabled,
    });

    const sched = generateCompoundingSchedule({
      startingCapital: startNum,
      targetCapital: targetNum,
      profitPercent: pctNum,
      compoundingEnabled,
      milestoneInterval: Number.isFinite(intervalNum) ? intervalNum : 10,
      maxRows: 500,
    });

    const keyIndices = Array.from(
      new Set([
        1,
        Math.min(40, req),
        Math.min(100, req),
        Math.min(req, sched.rows.length),
      ])
    ).filter((n) => n >= 1 && n <= sched.rows.length);

    return {
      valid: true as const,
      requiredTrades: req,
      projectedFinal: sched.projectedFinalCapital,
      keyMilestones: keyIndices.map((step) => sched.rows[step - 1]).filter(Boolean),
    };
  }, [startingCapital, targetCapital, profitPercent, compoundingEnabled, milestoneInterval, name]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const startNum = parseFloat(startingCapital);
    const targetNum = parseFloat(targetCapital);
    const pctNum = parseFloat(profitPercent);
    const intervalNum = parseInt(milestoneInterval || "10", 10) || 10;

    const customMilestones = customMilestonesText
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 25);

    setBusy(true);
    try {
      const res = await onSubmit({
        name: name.trim(),
        description: description.trim(),
        startingCapital: startNum,
        targetCapital: targetNum,
        profitPercent: pctNum,
        compoundingEnabled,
        currency,
        milestoneInterval: intervalNum,
        customStyleJson: {
          accentTheme,
          defaultViewMode,
          customMilestones,
          showCumulativeActual: true,
        },
        deadline: deadline || null,
      });

      if (!res.success) {
        setError(res.message);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-120 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-2xl rounded-2xl border border-border-solid bg-card shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-solid flex items-center justify-between bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
              <Target className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-clean">
                {editingGoal ? "Modify Trading Goal" : "Create Compounding Trading Goal"}
              </h2>
              <p className="text-[11px] text-muted">
                Enter lower &amp; upper capital limits to auto-generate the dynamic compounding checklist.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl bg-elevated hover:bg-overlay text-muted hover:text-clean flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {!editingGoal && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-dim mr-1">
                Presets:
              </span>
              {PRESET_TEMPLATES.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setName(p.name);
                    setStartingCapital(p.start);
                    setTargetCapital(p.target);
                    setProfitPercent(p.pct);
                    setCurrency(p.currency);
                    setCompoundingEnabled(p.compounding);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface hover:bg-accent/15 border border-border-solid hover:border-accent/40 text-[11px] font-semibold text-soft hover:text-accent transition-colors cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {editingGoal && (
            <div className="p-3 rounded-xl bg-accent/10 border border-accent/25 text-[11px] text-soft leading-relaxed flex items-start gap-2">
              <Sparkles className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              <span>
                Updating parameters dynamically recalculates pending &amp; future trades without altering any historical completed or losing trade logs.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-loss/15 border border-loss/35 text-xs text-loss flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="label">Goal Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. ₹15K to ₹1 Crore"
                className="input-field w-full text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="label">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as GoalCurrency)}
                className="input-field w-full text-xs sm:text-sm"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
          </div>

          {/* Lower -> Higher Capital Range & Return % */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Starting Capital (Lower Limit)</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={startingCapital}
                onChange={(e) => setStartingCapital(e.target.value)}
                className="input-field w-full font-mono text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="label">Target Capital (Upper Limit)</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={targetCapital}
                onChange={(e) => setTargetCapital(e.target.value)}
                className="input-field w-full font-mono text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="label">Expected Profit / Trade (%)</label>
              <input
                type="number"
                step="any"
                min="0.01"
                max="1000"
                required
                value={profitPercent}
                onChange={(e) => setProfitPercent(e.target.value)}
                className="input-field w-full font-mono text-xs sm:text-sm"
              />
            </div>
          </div>

          {/* Compounding Toggle + Style Customization */}
          <div className="p-3.5 rounded-xl bg-surface border border-border-solid space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-clean flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5 text-accent" /> Compounding Mode
                </div>
                <p className="text-[11px] text-muted">
                  {compoundingEnabled
                    ? "Enabled — profits compound step-by-step onto ending capital."
                    : "Disabled — linear target using fixed profit based on starting capital."}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={compoundingEnabled}
                  onChange={(e) => setCompoundingEnabled(e.target.checked)}
                  className="accent-accent h-4 w-4"
                />
                <span className="text-xs font-semibold text-soft">
                  {compoundingEnabled ? "Compounding On" : "Flat Linear"}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/30">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-dim block mb-1">
                  Milestone Every N Trades
                </label>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={milestoneInterval}
                  onChange={(e) => setMilestoneInterval(e.target.value)}
                  className="input-field w-full py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-dim block mb-1">
                  Custom Milestone Steps
                </label>
                <input
                  value={customMilestonesText}
                  onChange={(e) => setCustomMilestonesText(e.target.value)}
                  placeholder="e.g. 25, 40, 100"
                  className="input-field w-full py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-dim flex items-center gap-1 mb-1">
                  <Palette className="h-3 w-3 text-ai" /> Card Theme Style
                </label>
                <div className="flex items-center gap-1.5">
                  {(["accent", "profit", "ai", "warn"] as const).map((theme) => (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => setAccentTheme(theme)}
                      className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase border cursor-pointer transition-all ${
                        accentTheme === theme
                          ? "bg-accent text-white border-accent"
                          : "bg-card border-border-solid text-muted hover:text-clean"
                      }`}
                    >
                      {theme === "accent"
                        ? "Blue"
                        : theme === "profit"
                        ? "Green"
                        : theme === "ai"
                        ? "Purple"
                        : "Gold"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Target Deadline (Optional)</label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="input-field w-full text-xs"
              />
            </div>
            <div>
              <label className="label">Plan Notes / Rules (Optional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Risk max 1% per trade, stop after 2 losses"
                className="input-field w-full text-xs"
              />
            </div>
          </div>

          {/* Live Dynamic Auto-Calculation Preview */}
          <div className="p-3.5 rounded-xl bg-elevated/60 border border-border-solid space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-clean">Dynamic Auto-Calculation Preview</span>
              {parsedPreview.valid ? (
                <span className="font-mono font-bold text-profit">
                  {parsedPreview.requiredTrades === 0
                    ? "Target already reached"
                    : `${parsedPreview.requiredTrades} successful trades required`}
                </span>
              ) : (
                <span className="text-[11px] text-loss">{parsedPreview.error}</span>
              )}
            </div>

            {parsedPreview.valid && parsedPreview.keyMilestones && parsedPreview.keyMilestones.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {parsedPreview.keyMilestones.map((row) => (
                  <div
                    key={row.stepNumber}
                    className="p-2 rounded-lg bg-card border border-border/50 text-[10px] space-y-0.5"
                  >
                    <div className="font-mono font-bold text-accent">Trade #{row.stepNumber}</div>
                    <div className="text-muted font-mono truncate">
                      Start: {formatGoalMoney(row.plannedStartingCapital, currency)}
                    </div>
                    <div className="text-clean font-mono font-semibold truncate">
                      End: {formatGoalMoney(row.plannedEndingCapital, currency)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-solid">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs cursor-pointer"
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !parsedPreview.valid}
              className="btn-primary text-xs cursor-pointer disabled:opacity-50"
            >
              {busy
                ? "Saving..."
                : editingGoal
                ? "Save Parameter Changes"
                : "Create Goal & Generate Checklist"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

interface RecordStepModalProps {
  isOpen: boolean;
  onClose: () => void;
  goal: TradingGoalDTO;
  row: ChecklistRowView | null;
  currentActualCapital: number;
  linkableTrades: LinkableTradeOption[];
  alreadyLinkedTradeIds: Set<string>;
  usdInrRate: number;
  onRecord: (payload: {
    goalId: string;
    stepNumber: number;
    tradeId?: string | null;
    entryType: GoalTradeEntryType;
    actualPnl?: number | null;
    notes?: string | null;
    usdInrRate: number;
  }) => Promise<{ success: boolean; message: string }>;
}

export function RecordStepModal({
  isOpen,
  onClose,
  goal,
  row,
  currentActualCapital,
  linkableTrades,
  alreadyLinkedTradeIds,
  usdInrRate,
  onRecord,
}: RecordStepModalProps) {
  const [entryType, setEntryType] = useState<GoalTradeEntryType>("WIN");
  const [selectedTradeId, setSelectedTradeId] = useState<string>("");
  const [actualPnlInput, setActualPnlInput] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>("");

  const availableTrades = useMemo(
    () => linkableTrades.filter((t) => !alreadyLinkedTradeIds.has(t.id)),
    [linkableTrades, alreadyLinkedTradeIds]
  );

  useEffect(() => {
    if (!isOpen || !row) return;
    setError("");
    setSelectedTradeId("");
    setEntryType("WIN");
    setActualPnlInput(row.expectedProfit.toFixed(2));
    setNotes("");
  }, [isOpen, row]);

  if (!isOpen || !row || typeof document === "undefined") return null;

  const handleSelectTrade = (tradeId: string) => {
    setSelectedTradeId(tradeId);
    if (!tradeId) return;
    const found = availableTrades.find((t) => t.id === tradeId);
    if (!found) return;

    const raw = found.pnl;
    setActualPnlInput(String(raw));
    if (raw < 0) setEntryType("LOSS");
    else if (raw === 0) setEntryType("BREAKEVEN");
    else setEntryType("WIN");
  };

  const parsedPnl = entryType === "MISSED" ? 0 : parseFloat(actualPnlInput || "0");
  const projectedNextCapital =
    entryType === "MISSED"
      ? currentActualCapital
      : currentActualCapital + (Number.isFinite(parsedPnl) ? parsedPnl : 0);
  const vsPlanDelta = projectedNextCapital - row.plannedEndingCapital;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (entryType !== "MISSED" && !Number.isFinite(parsedPnl)) {
      setError("Please enter a valid numeric net profit/loss amount.");
      return;
    }
    setBusy(true);
    try {
      const res = await onRecord({
        goalId: goal.id,
        stepNumber: row.stepNumber,
        tradeId: selectedTradeId || null,
        entryType,
        actualPnl: entryType === "MISSED" ? 0 : parsedPnl,
        notes: notes.trim() || null,
        usdInrRate,
      });
      if (!res.success) {
        setError(res.message);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-120 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-lg rounded-2xl border border-border-solid bg-card shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border-solid flex items-center justify-between bg-surface">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-clean">
              Record Execution for Trade #{row.stepNumber}
            </h3>
            <p className="text-[11px] text-muted font-mono">
              Planned Target: {formatGoalMoney(row.plannedEndingCapital, goal.currency)} (+
              {formatGoalMoney(row.expectedProfit, goal.currency)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-xl bg-elevated text-muted hover:text-clean flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-loss/15 border border-loss/35 text-xs text-loss flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Result Type */}
          <div className="space-y-1.5">
            <label className="label">Execution Outcome</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: "WIN", label: "Completed Win", icon: TrendingUp },
                  { id: "LOSS", label: "Losing Trade", icon: TrendingDown },
                  { id: "BREAKEVEN", label: "Breakeven", icon: Minus },
                  { id: "MISSED", label: "Missed Step", icon: AlertTriangle },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = entryType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setEntryType(item.id);
                      if (item.id === "LOSS" && Number(actualPnlInput) > 0) {
                        setActualPnlInput(String(-Math.abs(Number(actualPnlInput))));
                      } else if (item.id === "WIN" && Number(actualPnlInput) <= 0) {
                        setActualPnlInput(row.expectedProfit.toFixed(2));
                      } else if (item.id === "BREAKEVEN" || item.id === "MISSED") {
                        setActualPnlInput("0");
                      }
                    }}
                    className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                      active
                        ? item.id === "WIN"
                          ? "bg-profit/20 border-profit text-profit"
                          : item.id === "LOSS"
                          ? "bg-loss/20 border-loss text-loss"
                          : "bg-warn/20 border-warn text-warn"
                        : "bg-surface border-border-solid text-muted hover:text-clean"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {entryType === "LOSS" && (
              <p className="text-[10px] text-warn leading-relaxed">
                Losing trades update your real capital honestly and are logged on Step #{row.stepNumber} without advancing the required {goal.profitPercent}% successful-trade counter.
              </p>
            )}
          </div>

          {/* Link Existing Journal Trade */}
          <div>
            <label className="label flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5 text-accent" /> Link Existing Journal Entry (Optional)
            </label>
            <select
              value={selectedTradeId}
              onChange={(e) => handleSelectTrade(e.target.value)}
              className="input-field w-full text-xs font-mono"
            >
              <option value="">-- Manual entry (no journal trade linked) --</option>
              {availableTrades.map((t) => (
                <option key={t.id} value={t.id}>
                  {new Date(t.date).toLocaleDateString()} · {t.instrument} ({t.outcome} {t.pnl >= 0 ? "+" : ""}
                  {t.pnl})
                </option>
              ))}
            </select>
          </div>

          {entryType !== "MISSED" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Actual Net Profit / Loss ({goal.currency})</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={actualPnlInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setActualPnlInput(val);
                    const n = parseFloat(val);
                    if (Number.isFinite(n)) {
                      if (n < 0) setEntryType("LOSS");
                      else if (n === 0) setEntryType("BREAKEVEN");
                      else setEntryType("WIN");
                    }
                  }}
                  className="input-field w-full font-mono text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="label">Resulting Actual Capital</label>
                <div className="input-field w-full font-mono text-xs sm:text-sm bg-elevated/50 flex items-center justify-between">
                  <span className="font-bold text-clean">
                    {formatGoalMoney(projectedNextCapital, goal.currency)}
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      vsPlanDelta >= 0 ? "text-profit" : "text-loss"
                    }`}
                  >
                    {vsPlanDelta >= 0 ? "Ahead" : "Behind"} {vsPlanDelta >= 0 ? "+" : ""}
                    {formatGoalMoney(vsPlanDelta, goal.currency)}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="label">Execution Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Setup quality, rule compliance, or takeaway..."
              className="input-field w-full text-xs resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-solid">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary text-xs cursor-pointer"
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary text-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{busy ? "Recording..." : "Save Execution Record"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export function DeleteGoalConfirmModal({
  isOpen,
  onClose,
  goalName,
  onConfirm,
}: {
  isOpen: boolean;
  onClose: () => void;
  goalName: string;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-120 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-md rounded-2xl border border-loss/40 bg-card p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-loss/15 text-loss flex items-center justify-center shrink-0">
            <Trash2 className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-clean">Delete Trading Goal?</h3>
            <p className="text-xs text-muted leading-relaxed">
              This will permanently delete <strong className="text-clean">&ldquo;{goalName}&rdquo;</strong> and all its goal-tracking records. Your main Trade Journal entries will NOT be deleted.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn-secondary text-xs cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-loss text-white text-xs font-bold hover:bg-loss/90 cursor-pointer disabled:opacity-60"
          >
            {busy ? "Deleting..." : "Yes, Delete Goal"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
