"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  BarChart3,
  ShieldCheck,
  HeartHandshake,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import { convertPnlToInr, formatAggregatedPnl } from "@/lib/utils/currency";

export interface JourneyTradeInput {
  id?: string;
  date: string | Date;
  instrument?: string | null;
  market?: string | null;
  setup?: string | null;
  outcome?: string | null;
  pnl?: number | null;
  actualRR?: number | null;
  rMultiple?: number | null;
  rulesFollowed?: boolean | null;
}

type DirectionState = "GOING_UP" | "GOING_DOWN" | "BREAKEVEN";

interface JourneyPoint {
  step: number;
  x: number;
  y: number;
  cumulative: number;
  planCumulative: number;
  planY: number;
  pnl: number;
  dateLabel: string;
  instrument: string;
  setup: string;
  outcome: string;
  rulesFollowed: boolean;
  stepDirection: DirectionState;
  pointColor: string;
}

interface PhaseCallout {
  id: string;
  x: number;
  y: number;
  direction: DirectionState;
  label: string;
  deltaPnl: number;
}

interface CandleBar {
  x: number;
  y: number;
  barWidth: number;
  barHeight: number;
  isWin: boolean;
  color: string;
  pnl: number;
  stepIndex: number;
}

function getDirectionMeta(dir: DirectionState) {
  if (dir === "GOING_UP") {
    return {
      label: "Going Up",
      shortLabel: "↗ Going Up",
      colorHex: "#0bd07f",
      badgeClass: "bg-profit/15 text-profit border-profit/35",
      textClass: "text-profit",
    };
  }
  if (dir === "GOING_DOWN") {
    return {
      label: "Going Down",
      shortLabel: "↘ Going Down",
      colorHex: "#ff5757",
      badgeClass: "bg-loss/15 text-loss border-loss/35",
      textClass: "text-loss",
    };
  }
  return {
    label: "Breakeven",
    shortLabel: "→ Breakeven",
    colorHex: "#f59e0b",
    badgeClass: "bg-warn/15 text-warn border-warn/35",
    textClass: "text-warn",
  };
}

export function TraderJourneyCurve({
  trades = [],
  rate = 85,
  compact = false,
  title = "Trader Journey Curve",
}: {
  trades: JourneyTradeInput[];
  rate?: number;
  compact?: boolean;
  title?: string;
}) {
  const [chartView, setChartView] = useState<"curve" | "candles">("curve");
  const [showPlanCurve, setShowPlanCurve] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const journey = useMemo(() => {
    const sorted = [...trades].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    if (sorted.length === 0) {
      return null;
    }

    let cum = 0;
    let planCum = 0;
    let peakCum = 0;
    let maxDrawdown = 0;
    let ruleBreakLeak = 0;
    let ruleBreakCount = 0;
    let avgWinSum = 0;
    let avgWinCount = 0;

    const rawSteps = sorted.map((t, idx) => {
      const pnlInr = convertPnlToInr(Number(t.pnl || 0), t.market || "", rate);
      const safePnl = Number.isFinite(pnlInr) ? pnlInr : 0;
      const followed = t.rulesFollowed !== false;

      const prevCum = cum;
      cum += safePnl;
      if (followed) {
        planCum += safePnl;
      } else {
        ruleBreakCount++;
        ruleBreakLeak += safePnl;
      }

      if (safePnl > 0) {
        avgWinSum += safePnl;
        avgWinCount++;
      }

      if (cum > peakCum) peakCum = cum;
      const dd = peakCum - cum;
      if (dd > maxDrawdown) maxDrawdown = dd;

      // Classify individual move relative to zero / flat tolerance
      const breakevenBand = Math.max(50, Math.abs(peakCum) * 0.015);
      let stepDirection: DirectionState = "BREAKEVEN";
      if (safePnl > breakevenBand * 0.25) stepDirection = "GOING_UP";
      else if (safePnl < -breakevenBand * 0.25) stepDirection = "GOING_DOWN";

      // Check if sitting right on overall ₹0 breakeven zone after recovery/crossing
      if (Math.abs(cum) <= breakevenBand && Math.abs(prevCum) > breakevenBand) {
        stepDirection = "BREAKEVEN";
      }

      return {
        step: idx + 1,
        cumulative: cum,
        planCumulative: planCum,
        pnl: safePnl,
        dateLabel: new Date(t.date).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        }),
        instrument: t.instrument || "Trade",
        setup: t.setup || "Setup",
        outcome: t.outcome || (safePnl > 0 ? "WIN" : safePnl < 0 ? "LOSS" : "BE"),
        rulesFollowed: followed,
        stepDirection,
      };
    });

    // Overall current journey direction (looking at recent trajectory + breakeven proximity)
    const lookback = Math.min(4, rawSteps.length);
    const windowStartCum =
      rawSteps.length > lookback ? rawSteps[rawSteps.length - 1 - lookback].cumulative : 0;
    const recentDelta = cum - windowStartCum;
    const allValues = [
      0,
      ...rawSteps.map((s) => s.cumulative),
      ...(showPlanCurve ? rawSteps.map((s) => s.planCumulative) : []),
    ];
    const minVal = Math.min(...allValues);
    const maxVal = Math.max(...allValues);
    const span = Math.max(maxVal - minVal, 100);
    const flatBand = span * 0.035;

    let currentDirection: DirectionState = "BREAKEVEN";
    if (Math.abs(cum) <= flatBand && rawSteps.length >= 2) {
      currentDirection = "BREAKEVEN";
    } else if (recentDelta > flatBand * 0.6) {
      currentDirection = "GOING_UP";
    } else if (recentDelta < -flatBand * 0.6) {
      currentDirection = "GOING_DOWN";
    } else if (cum > flatBand) {
      currentDirection = "GOING_UP";
    } else if (cum < -flatBand) {
      currentDirection = "GOING_DOWN";
    }

    // SVG Geometry
    const width = 680;
    const height = compact ? 185 : 225;
    const padX = 28;
    const padTop = 30;
    const padBottom = 22;
    const usableH = height - padTop - padBottom;
    const range = maxVal - minVal || 1;

    const toY = (val: number) =>
      padTop + usableH - ((val - minVal) / range) * usableH;

    const totalPts = rawSteps.length + 1;
    const toX = (idx: number) =>
      padX + (idx / Math.max(1, totalPts - 1)) * (width - padX * 2);

    const points: JourneyPoint[] = [
      {
        step: 0,
        x: toX(0),
        y: toY(0),
        cumulative: 0,
        planCumulative: 0,
        planY: toY(0),
        pnl: 0,
        dateLabel: "Start",
        instrument: "Starting Base",
        setup: "Breakeven Origin",
        outcome: "BE",
        rulesFollowed: true,
        stepDirection: "BREAKEVEN",
        pointColor: "#94a3b8",
      },
      ...rawSteps.map((s, idx) => {
        const ptIdx = idx + 1;
        const pointColor =
          s.pnl > 0 ? "#0bd07f" : s.pnl < 0 ? "#ff5757" : "#f59e0b";
        return {
          step: s.step,
          x: toX(ptIdx),
          y: toY(s.cumulative),
          cumulative: s.cumulative,
          planCumulative: s.planCumulative,
          planY: toY(s.planCumulative),
          pnl: s.pnl,
          dateLabel: s.dateLabel,
          instrument: s.instrument,
          setup: s.setup,
          outcome: s.outcome,
          rulesFollowed: s.rulesFollowed,
          stepDirection: s.stepDirection,
          pointColor,
        };
      }),
    ];

    const actualPath = points.reduce(
      (acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`),
      ""
    );
    const areaPath = `${actualPath} L ${points[points.length - 1].x} ${height - padBottom} L ${points[0].x} ${height - padBottom} Z`;

    const planPath = points.reduce(
      (acc, p, i) => (i === 0 ? `M ${p.x} ${p.planY}` : `${acc} L ${p.x} ${p.planY}`),
      ""
    );

    const segments = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      const dir: DirectionState =
        p2.cumulative > p1.cumulative
          ? "GOING_UP"
          : p2.cumulative < p1.cumulative
          ? "GOING_DOWN"
          : "BREAKEVEN";
      segments.push({
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        dir,
        color: getDirectionMeta(dir).colorHex,
      });
    }

    // Detect clean directional phase callout badges directly on the curve (up to 4 uncluttered markers)
    const callouts: PhaseCallout[] = [];
    if (points.length >= 2) {
      let bestUpDelta = 0;
      let bestUpPt: JourneyPoint | null = null;
      let bestDownDelta = 0;
      let bestDownPt: JourneyPoint | null = null;
      let breakevenPt: JourneyPoint | null = null;

      let runStart = 0;
      for (let i = 1; i < points.length; i++) {
        const prevDir: DirectionState =
          points[i].cumulative > points[i - 1].cumulative
            ? "GOING_UP"
            : points[i].cumulative < points[i - 1].cumulative
            ? "GOING_DOWN"
            : "BREAKEVEN";
        const nextDir: DirectionState | null =
          i < points.length - 1
            ? points[i + 1].cumulative > points[i].cumulative
              ? "GOING_UP"
              : points[i + 1].cumulative < points[i].cumulative
              ? "GOING_DOWN"
              : "BREAKEVEN"
            : null;

        if (nextDir !== prevDir || i === points.length - 1) {
          const runDelta = points[i].cumulative - points[runStart].cumulative;
          const midIdx = Math.max(1, Math.round((runStart + i) / 2));
          const anchor = points[i];
          if (prevDir === "GOING_UP" && runDelta > bestUpDelta) {
            bestUpDelta = runDelta;
            bestUpPt = points[midIdx];
          }
          if (prevDir === "GOING_DOWN" && runDelta < bestDownDelta) {
            bestDownDelta = runDelta;
            bestDownPt = anchor;
          }
          runStart = i;
        }

        // Closest crossing / sitting near ₹0 Breakeven after trade 1
        if (i >= 1 && Math.abs(points[i].cumulative) <= flatBand * 1.4 && !breakevenPt) {
          breakevenPt = points[i];
        }
      }

      if (bestUpPt) {
        callouts.push({
          id: "up-leg",
          x: bestUpPt.x,
          y: Math.max(18, bestUpPt.y - 16),
          direction: "GOING_UP",
          label: "Going Up",
          deltaPnl: bestUpDelta,
        });
      }
      if (bestDownPt) {
        callouts.push({
          id: "down-leg",
          x: bestDownPt.x,
          y: Math.min(height - 14, bestDownPt.y + 18),
          direction: "GOING_DOWN",
          label: "Going Down",
          deltaPnl: bestDownDelta,
        });
      }
      if (breakevenPt && (!bestUpPt || Math.abs(breakevenPt.x - bestUpPt.x) > 70)) {
        callouts.push({
          id: "be-zone",
          x: breakevenPt.x,
          y: Math.max(18, breakevenPt.y - 16),
          direction: "BREAKEVEN",
          label: "Breakeven",
          deltaPnl: breakevenPt.cumulative,
        });
      }
    }

    const zeroY = minVal <= 0 && maxVal >= 0 ? toY(0) : null;

    // Candle bars view
    const maxAbsPnl = Math.max(...rawSteps.map((s) => Math.abs(s.pnl)), 100);
    const midY = padTop + usableH / 2;
    const barW = Math.min(20, Math.max(6, (width - padX * 2) / rawSteps.length - 4));
    const candleBars: CandleBar[] = rawSteps.map((s, i) => {
      const cx = points[i + 1].x;
      const isWin = s.pnl >= 0;
      const bh = Math.max(4, (Math.abs(s.pnl) / maxAbsPnl) * (usableH / 2 - 8));
      return {
        x: cx,
        y: isWin ? midY - bh : midY,
        barWidth: barW,
        barHeight: bh,
        isWin,
        color: s.pnl > 0 ? "#0bd07f" : s.pnl < 0 ? "#ff5757" : "#f59e0b",
        pnl: s.pnl,
        stepIndex: i + 1,
      };
    });

    const avgWin = avgWinCount > 0 ? avgWinSum / avgWinCount : 0;
    const distanceToBreakeven = cum < 0 ? Math.abs(cum) : 0;
    const winsToRecover =
      distanceToBreakeven > 0 && avgWin > 0
        ? Math.ceil(distanceToBreakeven / avgWin)
        : null;

    return {
      points,
      actualPath,
      areaPath,
      planPath,
      segments,
      callouts,
      zeroY,
      candleBars,
      minVal,
      maxVal,
      width,
      height,
      padX,
      padTop,
      padBottom,
      midY,
      finalCum: cum,
      finalPlanCum: planCum,
      peakCum,
      maxDrawdown,
      currentDirection,
      ruleBreakCount,
      ruleBreakLeak,
      distanceToBreakeven,
      winsToRecover,
      totalExecutions: rawSteps.length,
    };
  }, [trades, rate, showPlanCurve, compact]);

  if (!journey) {
    return (
      <div className="card p-5 rounded-2xl border border-border-solid bg-card space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-clean flex items-center gap-2">
            <Activity className="h-4 w-4 text-accent" /> {title}
          </h3>
          <span className="badge badge-neutral text-[10px]">→ Breakeven Origin</span>
        </div>
        <p className="text-xs text-muted leading-relaxed">
          Your curve starts at ₹0 Breakeven. Every trader begins at zero — log your first trade cleanly within rules to start mapping your Going Up, Going Down, and Breakeven trajectory.
        </p>
      </div>
    );
  }

  const currentMeta = getDirectionMeta(journey.currentDirection);
  const inspectedPt =
    selectedIndex !== null && journey.points[selectedIndex]
      ? journey.points[selectedIndex]
      : journey.points[journey.points.length - 1];
  const inspectedDir = getDirectionMeta(inspectedPt.stepDirection);

  const disciplineGap = journey.finalPlanCum - journey.finalCum;
  const hasSignificantRuleLeak = journey.ruleBreakCount > 0 && disciplineGap > 0;

  return (
    <div className="card p-3.5 sm:p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-3.5 w-full max-w-full min-w-0 overflow-hidden">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-bold text-clean flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent shrink-0" />
              <span>{title}</span>
            </h3>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${currentMeta.badgeClass}`}
            >
              {journey.currentDirection === "GOING_UP" ? (
                <TrendingUp className="h-3 w-3" />
              ) : journey.currentDirection === "GOING_DOWN" ? (
                <TrendingDown className="h-3 w-3" />
              ) : (
                <Minus className="h-3 w-3" />
              )}
              <span>Currently: {currentMeta.label}</span>
            </span>
          </div>
          <p className="text-[11px] text-muted">
            Full equity path showing <span className="text-profit font-semibold">Going Up</span> climbs,{" "}
            <span className="text-loss font-semibold">Going Down</span> dips &{" "}
            <span className="text-warn font-semibold">Breakeven</span> balance ({journey.totalExecutions} trades).
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowPlanCurve((v) => !v)}
            title="Compare your real equity curve against your Plan-Only curve (trades where you followed all rules)"
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-semibold border transition-all cursor-pointer ${
              showPlanCurve
                ? "bg-ai/15 text-ai border-ai/35"
                : "bg-surface text-muted border-border-solid hover:text-clean"
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            <span>Plan-Only Ghost</span>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 bg-surface border border-border-solid rounded-xl text-[10px] sm:text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setChartView("curve")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all cursor-pointer ${
                chartView === "curve"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-clean"
              }`}
            >
              <Activity className="h-3 w-3" />
              <span>Curve</span>
            </button>
            <button
              type="button"
              onClick={() => setChartView("candles")}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg transition-all cursor-pointer ${
                chartView === "candles"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-clean"
              }`}
            >
              <BarChart3 className="h-3 w-3" />
              <span>Flow Bars</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Inspected Point Strip (Works on both Mobile Tap and Desktop Hover!) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface/80 border border-border/50 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="font-mono font-bold text-clean">
            {inspectedPt.step === 0 ? "Origin (#0)" : `#${inspectedPt.step} ${inspectedPt.instrument}`}
          </span>
          <span className="text-dim font-mono">· {inspectedPt.dateLabel}</span>
          {inspectedPt.step > 0 && (
            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${inspectedDir.badgeClass}`}>
              {inspectedDir.shortLabel}
            </span>
          )}
          {inspectedPt.step > 0 && !inspectedPt.rulesFollowed && (
            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-loss/15 text-loss border border-loss/25">
              Rule Broken
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 font-mono shrink-0">
          {inspectedPt.step > 0 && (
            <span className={`font-bold ${inspectedPt.pnl >= 0 ? "text-profit" : "text-loss"}`}>
              {inspectedPt.pnl >= 0 ? "+" : ""}
              {formatAggregatedPnl(inspectedPt.pnl)}
            </span>
          )}
          <span className="text-soft font-semibold">
            Curve:{" "}
            <span className={inspectedPt.cumulative >= 0 ? "text-profit" : "text-loss"}>
              {formatAggregatedPnl(inspectedPt.cumulative)}
            </span>
          </span>
          {showPlanCurve && (
            <span className="hidden md:inline text-ai font-semibold">
              Plan-Only: {formatAggregatedPnl(inspectedPt.planCumulative)}
            </span>
          )}
        </div>
      </div>

      {/* Main SVG Journey Chart */}
      <div className={`relative w-full ${compact ? "h-48 sm:h-52" : "h-56 sm:h-64"} bg-surface/50 rounded-xl p-2 sm:p-3 border border-border-solid overflow-hidden`}>
        <svg
          className="w-full h-full overflow-visible"
          viewBox={`0 0 ${journey.width} ${journey.height}`}
          preserveAspectRatio="none"
          onMouseLeave={() => setSelectedIndex(null)}
        >
          <defs>
            <linearGradient id="journeySplitFill" x1="0" y1="0" x2="0" y2="1">
              {journey.zeroY !== null ? (
                <>
                  <stop offset="0%" stopColor="#0bd07f" stopOpacity="0.26" />
                  <stop
                    offset={`${Math.min(94, Math.max(6, (journey.zeroY / journey.height) * 100))}%`}
                    stopColor="#0bd07f"
                    stopOpacity="0.03"
                  />
                  <stop
                    offset={`${Math.min(94, Math.max(6, (journey.zeroY / journey.height) * 100))}%`}
                    stopColor="#ff5757"
                    stopOpacity="0.03"
                  />
                  <stop offset="100%" stopColor="#ff5757" stopOpacity="0.24" />
                </>
              ) : (
                <>
                  <stop
                    offset="0%"
                    stopColor={journey.finalCum >= 0 ? "#0bd07f" : "#ff5757"}
                    stopOpacity="0.25"
                  />
                  <stop
                    offset="100%"
                    stopColor={journey.finalCum >= 0 ? "#0bd07f" : "#ff5757"}
                    stopOpacity="0.02"
                  />
                </>
              )}
            </linearGradient>
          </defs>

          {/* ₹0 Breakeven Reference Line */}
          {journey.zeroY !== null && (
            <line
              x1={journey.padX}
              y1={journey.zeroY}
              x2={journey.width - journey.padX}
              y2={journey.zeroY}
              stroke="rgba(245, 158, 11, 0.5)"
              strokeDasharray="5 4"
              strokeWidth="1.2"
            />
          )}

          {/* Crosshair on inspected trade */}
          {selectedIndex !== null && journey.points[selectedIndex] && (
            <line
              x1={journey.points[selectedIndex].x}
              y1={journey.padTop - 8}
              x2={journey.points[selectedIndex].x}
              y2={journey.height - journey.padBottom}
              stroke="rgba(148,163,184,0.35)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
          )}

          {chartView === "curve" ? (
            <>
              <path d={journey.areaPath} fill="url(#journeySplitFill)" />

              {/* Plan-Only Counterfactual Overlay */}
              {showPlanCurve && (
                <path
                  d={journey.planPath}
                  fill="none"
                  stroke="#a855f7"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  strokeOpacity="0.8"
                />
              )}

              {/* Directional Colored Segments */}
              {journey.segments.map((seg, i) => (
                <line
                  key={`jseg-${i}`}
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke={seg.color}
                  strokeWidth={selectedIndex === i + 1 ? "3.6" : "2.6"}
                  strokeLinecap="round"
                />
              ))}

              {/* Interactive Dots */}
              {journey.points.map((p, i) => {
                const isSel = selectedIndex === i;
                return (
                  <g key={`jpt-${i}`}>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="16"
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setSelectedIndex(i)}
                      onClick={() => setSelectedIndex(i)}
                    />
                    {isSel && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r="8"
                        fill="none"
                        stroke={p.pointColor}
                        strokeWidth="2"
                        className="animate-ping opacity-75"
                      />
                    )}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSel ? 5.5 : 3.6}
                      fill={p.pointColor}
                      stroke={isSel ? "#ffffff" : "rgba(15,23,42,0.8)"}
                      strokeWidth={isSel ? 2 : 1.3}
                      className="cursor-pointer transition-all duration-150"
                    />
                  </g>
                );
              })}
            </>
          ) : (
            <g>
              <line
                x1={journey.padX}
                y1={journey.midY}
                x2={journey.width - journey.padX}
                y2={journey.midY}
                stroke="rgba(245, 158, 11, 0.35)"
                strokeDasharray="4 4"
                strokeWidth="1.2"
              />
              {journey.candleBars.map((bar, i) => {
                const isSel = selectedIndex === bar.stepIndex;
                return (
                  <g
                    key={`jbar-${i}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setSelectedIndex(bar.stepIndex)}
                    onClick={() => setSelectedIndex(bar.stepIndex)}
                  >
                    <rect
                      x={bar.x - bar.barWidth / 2}
                      y={bar.y}
                      width={bar.barWidth}
                      height={bar.barHeight}
                      rx="3"
                      fill={bar.color}
                      fillOpacity={isSel ? 1 : 0.85}
                      stroke={isSel ? "#ffffff" : bar.color}
                      strokeWidth={isSel ? 1.5 : 1}
                    />
                  </g>
                );
              })}
              <path
                d={journey.actualPath}
                fill="none"
                stroke="rgba(148,163,184,0.5)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            </g>
          )}
        </svg>

        {/* Crisp Unstretched HTML Overlays: ₹0 Breakeven Marker + Curve Phase Direction Pills */}
        {journey.zeroY !== null && chartView === "curve" && (
          <div
            className="pointer-events-none absolute right-3 -translate-y-full px-1.5 py-0.5 rounded bg-warn/15 border border-warn/30 text-[9px] font-mono font-bold text-warn"
            style={{
              top: `${Math.min(92, Math.max(10, (journey.zeroY / journey.height) * 100))}%`,
            }}
          >
            ₹0 Breakeven
          </div>
        )}

        {chartView === "curve" &&
          journey.callouts.map((c) => {
            const meta = getDirectionMeta(c.direction);
            const leftPct = Math.min(86, Math.max(14, (c.x / journey.width) * 100));
            const topPct = Math.min(86, Math.max(12, (c.y / journey.height) * 100));
            return (
              <div
                key={c.id}
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold border backdrop-blur-sm shadow-xs whitespace-nowrap ${meta.badgeClass}`}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              >
                {meta.shortLabel}
              </div>
            );
          })}
      </div>

      {/* Chart Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted font-mono">
        <div className="flex items-center flex-wrap gap-3">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-profit" />
            <span>Going Up (Climb)</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-loss" />
            <span>Going Down (Dip)</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-warn" />
            <span>Breakeven (Flat / ₹0)</span>
          </span>
          {showPlanCurve && (
            <span className="flex items-center gap-1.5">
              <span className="w-3 border-t-2 border-dashed border-ai" />
              <span className="text-ai">Plan-Only (Rules Followed)</span>
            </span>
          )}
        </div>
        <span className="text-dim">Tap or hover any point to inspect</span>
      </div>

      {/* Empathetic Recovery & Struggling-Trader Support Bar */}
      <div className="p-3 sm:p-3.5 rounded-xl bg-surface/90 border border-border/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-ai/15 text-ai flex items-center justify-center shrink-0 mt-0.5">
            <HeartHandshake className="h-4 w-4" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-bold text-clean flex items-center gap-1.5 flex-wrap">
              <span>
                {journey.currentDirection === "GOING_DOWN"
                  ? "Drawdown Perspective: Protect Capital, Not Ego"
                  : journey.currentDirection === "BREAKEVEN"
                  ? "Breakeven Consolidation: Wait Cleanly for Your A+ Edge"
                  : "Momentum Note: Stay Identical in Risk Sizing"}
              </span>
              {hasSignificantRuleLeak && (
                <span className="px-2 py-0.2 rounded-full text-[9px] font-mono bg-ai/15 text-ai border border-ai/30">
                  Plan-Only Curve is {formatAggregatedPnl(journey.finalPlanCum)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-soft leading-relaxed">
              {hasSignificantRuleLeak ? (
                <>
                  Your real curve sits at{" "}
                  <strong className={journey.finalCum >= 0 ? "text-profit" : "text-loss"}>
                    {formatAggregatedPnl(journey.finalCum)}
                  </strong>
                  , while your Plan-Only trades are at{" "}
                  <strong className="text-ai">{formatAggregatedPnl(journey.finalPlanCum)}</strong>.{" "}
                  {journey.ruleBreakCount} rule-break trade(s) created a{" "}
                  <strong className="text-loss">{formatAggregatedPnl(disciplineGap)}</strong> leak—your core setup works when you obey rules.
                </>
              ) : journey.currentDirection === "GOING_DOWN" ? (
                <>
                  Every top trader experiences Going Down legs. Max drawdown from peak is{" "}
                  <strong className="text-loss">-{formatAggregatedPnl(journey.maxDrawdown)}</strong>
                  {journey.winsToRecover
                    ? ` (about ${journey.winsToRecover} average win${journey.winsToRecover > 1 ? "s" : ""} from ₹0 Breakeven)`
                    : ""}. Cut lot size by 50% until 3 consecutive disciplined executions flatten the slope.
                </>
              ) : journey.currentDirection === "BREAKEVEN" ? (
                <>
                  Hovering near Breakeven builds patience muscle. Avoid forcing low-conviction trades just to push the line upward—let clean setup criteria pull you into a Going Up leg.
                </>
              ) : (
                <>
                  Slope is Going Up cleanly (Peak: <strong className="text-profit">{formatAggregatedPnl(journey.peakCum)}</strong>). Keep identical position sizing—do not widen risk after wins.
                </>
              )}
            </p>
          </div>
        </div>

        <Link
          href="/ai-coach"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-ai-muted hover:bg-ai/20 text-ai border border-ai/30 text-[11px] font-semibold transition-all shrink-0 self-start md:self-center"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Debrief Journey</span>
          <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
