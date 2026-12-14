"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Plus,
  Clock,
  Target,
  Award,
  Layers,
  Calendar,
  Filter,
  Flame,
  Activity,
  Percent,
  Dna,
  BrainCircuit,
  CalendarRange,
  ShieldCheck,
  AlertTriangle,
  HeartHandshake,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip as RechartsTooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Cell,
  ReferenceLine,
} from "recharts";
import { convertPnlToInr, formatAggregatedPnl } from "@/lib/utils/currency";
import { useExchangeRate } from "@/lib/hooks/use-exchange-rate";
import { TraderJourneyCurve } from "@/components/analytics/trader-journey-curve";

interface TradeData {
  id: string;
  date: string | Date;
  market?: string | null;
  instrument?: string | null;
  session?: string | null;
  setup?: string | null;
  outcome?: string | null;
  pnl?: number | null;
  rMultiple?: number | null;
  actualRR?: number | null;
  riskPercent?: number | null;
  entryTime?: string | Date | null;
  exitTime?: string | Date | null;
  rulesFollowed?: boolean | null;
  emotions?: { emotion: string; stage?: string }[];
  mistakes?: { mistake: string }[];
  strategy?: { name: string } | null;
}

type AnalyticsTab = "overview" | "dna" | "audits";

export function AnalyticsView({
  initialTrades = [],
}: {
  initialTrades?: TradeData[];
  usdInrRate?: number;
}) {
  const { rate: hookRate } = useExchangeRate();
  const usdInrRate = Number.isFinite(hookRate) && hookRate > 0 ? hookRate : 85.0;

  const [activeTab, setActiveTab] = useState<AnalyticsTab>("overview");

  useEffect(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam === "overview" || tabParam === "dna" || tabParam === "audits") {
        setActiveTab(tabParam);
      }
    } catch {}
  }, []);
  const [selectedMarket, setSelectedMarket] = useState<string>("ALL");
  const [selectedSession, setSelectedSession] = useState<string>("ALL");
  const [timeRange, setTimeRange] = useState<"ALL" | "30D" | "90D">("ALL");

  const markets = useMemo(() => {
    const set = new Set(initialTrades.map((t) => t.market || "Other"));
    return ["ALL", ...Array.from(set)];
  }, [initialTrades]);

  const sessions = useMemo(() => {
    const set = new Set(initialTrades.map((t) => t.session || "Regular"));
    return ["ALL", ...Array.from(set)];
  }, [initialTrades]);

  const filteredTrades = useMemo(() => {
    let list = [...initialTrades];

    if (selectedMarket !== "ALL") {
      list = list.filter((t) => (t.market || "Other") === selectedMarket);
    }
    if (selectedSession !== "ALL") {
      list = list.filter((t) => (t.session || "Regular") === selectedSession);
    }
    if (timeRange !== "ALL") {
      const now = new Date().getTime();
      const days = timeRange === "30D" ? 30 : 90;
      const cutoff = now - days * 24 * 60 * 60 * 1000;
      list = list.filter((t) => new Date(t.date).getTime() >= cutoff);
    }

    return list.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [initialTrades, selectedMarket, selectedSession, timeRange]);

  const totalTrades = filteredTrades.length;
  const wins = filteredTrades.filter((t) => t.outcome === "WIN");
  const losses = filteredTrades.filter((t) => t.outcome === "LOSS");
  const winCount = wins.length;
  const lossCount = losses.length;
  const winRate = totalTrades > 0 ? ((winCount / totalTrades) * 100).toFixed(1) : "0.0";

  const tradesWithInrPnL = useMemo(() => {
    return filteredTrades.map((t) => ({
      ...t,
      marketClean: t.market || "Other",
      sessionClean: t.session || "Regular",
      pnlInr: convertPnlToInr(Number(t.pnl || 0), t.market || "", usdInrRate),
    }));
  }, [filteredTrades, usdInrRate]);

  const totalPnLInr = useMemo(() => {
    return tradesWithInrPnL.reduce((sum, t) => sum + (Number.isFinite(t.pnlInr) ? t.pnlInr : 0), 0);
  }, [tradesWithInrPnL]);

  const grossProfit = useMemo(() => {
    return tradesWithInrPnL
      .filter((t) => t.pnlInr > 0)
      .reduce((sum, t) => sum + t.pnlInr, 0);
  }, [tradesWithInrPnL]);

  const grossLoss = useMemo(() => {
    return Math.abs(
      tradesWithInrPnL
        .filter((t) => t.pnlInr < 0)
        .reduce((sum, t) => sum + t.pnlInr, 0)
    );
  }, [tradesWithInrPnL]);

  const profitFactor = useMemo(() => {
    if (grossLoss === 0) return grossProfit > 0 ? "∞" : "0.00";
    return (grossProfit / grossLoss).toFixed(2);
  }, [grossProfit, grossLoss]);

  const avgRR = useMemo(() => {
    if (totalTrades === 0) return "0.00";
    const sum = filteredTrades.reduce((acc, t) => acc + Number(t.actualRR || t.rMultiple || 0), 0);
    return (sum / totalTrades).toFixed(2);
  }, [filteredTrades, totalTrades]);

  const avgHoldingTimeFormatted = useMemo(() => {
    const withDuration = filteredTrades.filter((t) => t.entryTime && t.exitTime);
    if (withDuration.length === 0) return "—";
    const totalMins = withDuration.reduce((acc, t) => {
      const start = new Date(t.entryTime!).getTime();
      const end = new Date(t.exitTime!).getTime();
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        return acc + (end - start) / (1000 * 60);
      }
      return acc;
    }, 0);
    const avgMins = Math.round(totalMins / withDuration.length);
    if (!Number.isFinite(avgMins) || avgMins <= 0) return "—";
    const h = Math.floor(avgMins / 60);
    const m = avgMins % 60;
    return `${h}h ${m}m`;
  }, [filteredTrades]);

  const { currentStreak, bestStreak } = useMemo(() => {
    let current = 0;
    let best = 0;

    filteredTrades.forEach((t) => {
      if (t.outcome === "WIN") {
        if (current >= 0) current++;
        else current = 1;
        if (current > best) best = current;
      } else if (t.outcome === "LOSS") {
        if (current <= 0) current--;
        else current = -1;
      }
    });

    return { currentStreak: current, bestStreak: best };
  }, [filteredTrades]);

  const marketBreakdown = useMemo(() => {
    const map: Record<string, { trades: number; wins: number; pnl: number }> = {};
    tradesWithInrPnL.forEach((t) => {
      const m = t.marketClean;
      if (!map[m]) map[m] = { trades: 0, wins: 0, pnl: 0 };
      map[m].trades += 1;
      if (t.outcome === "WIN") map[m].wins += 1;
      map[m].pnl += t.pnlInr;
    });

    return Object.entries(map).map(([m, data]) => ({
      market: m,
      trades: data.trades,
      winRate: ((data.wins / data.trades) * 100).toFixed(0),
      pnl: data.pnl,
    }));
  }, [tradesWithInrPnL]);

  const sessionBreakdown = useMemo(() => {
    const map: Record<string, { trades: number; wins: number; pnl: number }> = {};
    tradesWithInrPnL.forEach((t) => {
      const s = t.sessionClean;
      if (!map[s]) map[s] = { trades: 0, wins: 0, pnl: 0 };
      map[s].trades += 1;
      if (t.outcome === "WIN") map[s].wins += 1;
      map[s].pnl += t.pnlInr;
    });

    return Object.entries(map).map(([s, data]) => ({
      session: s,
      trades: data.trades,
      winRate: ((data.wins / data.trades) * 100).toFixed(0),
      pnl: data.pnl,
    }));
  }, [tradesWithInrPnL]);

  const dayOfWeekBreakdown = useMemo(() => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const map: Record<string, { trades: number; wins: number; pnl: number }> = {};
    days.forEach((d) => (map[d] = { trades: 0, wins: 0, pnl: 0 }));

    tradesWithInrPnL.forEach((t) => {
      const dNum = new Date(t.date).getDay();
      const dayName = days[dNum >= 0 && dNum <= 6 ? dNum : 0];
      if (map[dayName]) {
        map[dayName].trades += 1;
        if (t.outcome === "WIN") map[dayName].wins += 1;
        map[dayName].pnl += t.pnlInr;
      }
    });

    return days
      .filter((d) => map[d].trades > 0)
      .map((d) => ({
        day: d,
        trades: map[d].trades,
        winRate: ((map[d].wins / map[d].trades) * 100).toFixed(0),
        pnl: map[d].pnl,
      }));
  }, [tradesWithInrPnL]);

  const topMarket = useMemo(() => {
    if (marketBreakdown.length === 0) return "N/A";
    return [...marketBreakdown].sort((a, b) => b.trades - a.trades)[0]?.market || "N/A";
  }, [marketBreakdown]);

  const bestSession = useMemo(() => {
    if (sessionBreakdown.length === 0) return "N/A";
    return [...sessionBreakdown].sort((a, b) => b.pnl - a.pnl)[0]?.session || "N/A";
  }, [sessionBreakdown]);

  const rulesFollowedCount = useMemo(() => {
    return filteredTrades.filter((t) => Boolean(t.rulesFollowed)).length;
  }, [filteredTrades]);

  const ruleFollowRate = totalTrades > 0 ? ((rulesFollowedCount / totalTrades) * 100).toFixed(1) : "100";

  const psychologyScore = useMemo(() => {
    if (totalTrades === 0) return 100;
    const ruleScore = (rulesFollowedCount / totalTrades) * 70;
    const winScore = (Number(winRate) / 100) * 30;
    return Math.min(100, Math.max(0, Math.round(ruleScore + winScore)));
  }, [totalTrades, rulesFollowedCount, winRate]);

  // Extended DNA & Struggling-Trader Diagnostics
  const dnaAnalytics = useMemo(() => {
    const followed = tradesWithInrPnL.filter((t) => t.rulesFollowed !== false);
    const broken = tradesWithInrPnL.filter((t) => t.rulesFollowed === false);

    const followedPnl = followed.reduce((s, t) => s + t.pnlInr, 0);
    const brokenPnl = broken.reduce((s, t) => s + t.pnlInr, 0);
    const followedWinRate =
      followed.length > 0
        ? Math.round((followed.filter((t) => t.outcome === "WIN").length / followed.length) * 100)
        : 0;
    const brokenWinRate =
      broken.length > 0
        ? Math.round((broken.filter((t) => t.outcome === "WIN").length / broken.length) * 100)
        : 0;

    const setupMap: Record<string, { setup: string; trades: number; wins: number; pnl: number }> = {};
    const emotionMap: Record<string, { emotion: string; count: number; pnl: number }> = {};
    const mistakeMap: Record<string, { mistake: string; count: number; pnl: number }> = {};
    const monthlyMap: Record<string, { month: string; trades: number; wins: number; pnl: number }> = {};

    let peak = 0;
    let cum = 0;
    let maxDD = 0;

    for (const t of tradesWithInrPnL) {
      cum += t.pnlInr;
      if (cum > peak) peak = cum;
      if (peak - cum > maxDD) maxDD = peak - cum;

      const st = (t.strategy?.name || t.setup || "Unclassified").slice(0, 26);
      setupMap[st] = setupMap[st] || { setup: st, trades: 0, wins: 0, pnl: 0 };
      setupMap[st].trades += 1;
      if (t.outcome === "WIN") setupMap[st].wins += 1;
      setupMap[st].pnl += t.pnlInr;

      const mKey = new Date(t.date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      monthlyMap[mKey] = monthlyMap[mKey] || { month: mKey, trades: 0, wins: 0, pnl: 0 };
      monthlyMap[mKey].trades += 1;
      if (t.outcome === "WIN") monthlyMap[mKey].wins += 1;
      monthlyMap[mKey].pnl += t.pnlInr;

      const seenEm = new Set<string>();
      (t.emotions || []).forEach((e) => {
        const label = (e.emotion || "").trim();
        if (!label || seenEm.has(label)) return;
        seenEm.add(label);
        emotionMap[label] = emotionMap[label] || { emotion: label, count: 0, pnl: 0 };
        emotionMap[label].count += 1;
        emotionMap[label].pnl += t.pnlInr;
      });

      const seenMs = new Set<string>();
      (t.mistakes || []).forEach((m) => {
        const label = (m.mistake || "").trim();
        if (!label || seenMs.has(label)) return;
        seenMs.add(label);
        mistakeMap[label] = mistakeMap[label] || { mistake: label, count: 0, pnl: 0 };
        mistakeMap[label].count += 1;
        mistakeMap[label].pnl += t.pnlInr;
      });
    }

    const setupList = Object.values(setupMap)
      .sort((a, b) => b.pnl - a.pnl)
      .slice(0, 6);
    const emotionList = Object.values(emotionMap)
      .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl))
      .slice(0, 6);
    const mistakeList = Object.values(mistakeMap)
      .sort((a, b) => a.pnl - b.pnl)
      .slice(0, 5);
    const monthlyList = Object.values(monthlyMap);

    const avgWin = winCount > 0 ? grossProfit / winCount : 0;
    const avgLoss = lossCount > 0 ? grossLoss / lossCount : 0;
    const payoffRatio = avgLoss > 0 ? (avgWin / avgLoss).toFixed(2) : avgWin > 0 ? "∞" : "0.00";
    const expectancy = totalTrades > 0 ? totalPnLInr / totalTrades : 0;
    const recoveryFactor = maxDD > 0 ? (totalPnLInr / maxDD).toFixed(2) : totalPnLInr > 0 ? "∞" : "0.00";

    const pfScore =
      profitFactor === "∞" ? 95 : Math.min(100, Math.max(0, Math.round(Number(profitFactor) * 35)));
    const rrScore = Math.min(100, Math.max(0, Math.round(Number(avgRR) * 35)));
    const consistencyScore = Math.min(100, Math.max(0, Math.round(Number(winRate))));
    const survivalScore =
      grossProfit + grossLoss === 0
        ? 80
        : Math.min(100, Math.max(15, Math.round(100 - (maxDD / Math.max(grossProfit + grossLoss, 1)) * 100)));

    const radarData = [
      { axis: "Discipline", score: Math.round(Number(ruleFollowRate)) },
      { axis: "Win Rate", score: consistencyScore },
      { axis: "R:R Edge", score: rrScore },
      { axis: "Composure", score: psychologyScore },
      { axis: "Survival", score: survivalScore },
      { axis: "Profit Edge", score: pfScore },
    ];

    return {
      followedCount: followed.length,
      brokenCount: broken.length,
      followedPnl,
      brokenPnl,
      followedWinRate,
      brokenWinRate,
      setupList,
      emotionList,
      mistakeList,
      monthlyList,
      avgWin,
      avgLoss,
      payoffRatio,
      expectancy,
      maxDD,
      recoveryFactor,
      radarData,
    };
  }, [
    tradesWithInrPnL,
    winCount,
    lossCount,
    grossProfit,
    grossLoss,
    totalTrades,
    totalPnLInr,
    profitFactor,
    avgRR,
    winRate,
    ruleFollowRate,
    psychologyScore,
  ]);

  if (initialTrades.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-clean flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-accent" /> Performance Hub
          </h1>
          <p className="text-xs text-muted mt-0.5">Quantitative fingerprint, equity curves, and performance audits.</p>
        </div>

        <div className="card p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto rounded-2xl border border-border-solid bg-card shadow-sm">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/10 text-accent flex items-center justify-center">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-clean">No Analytics Data Available</h3>
            <p className="text-xs text-muted leading-relaxed max-w-md mx-auto">
              Your cumulative equity growth curve, R-multiple distributions, and session-level PnL breakdowns will generate automatically once you record trades.
            </p>
          </div>
          <div className="pt-2">
            <Link href="/trades/new" className="btn-primary text-xs cursor-pointer inline-flex items-center gap-1.5">
              <Plus className="h-4 w-4" /> Log Your First Trade
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0 overflow-x-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-solid pb-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-clean flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-accent shrink-0" />
            <span className="truncate">Performance &amp; Intelligence Hub</span>
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Quantitative execution stats, trading fingerprint, equity curve, and discipline reviews.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface border border-border-solid rounded-xl w-full sm:w-auto max-w-full overflow-x-auto no-scrollbar self-start sm:self-auto">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "overview"
                ? "bg-accent text-white shadow-sm"
                : "text-muted hover:text-clean"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" /> P&L & Equity
          </button>
          <button
            onClick={() => setActiveTab("dna")}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "dna"
                ? "bg-accent text-white shadow-sm"
                : "text-muted hover:text-clean"
            }`}
          >
            <Dna className="h-3.5 w-3.5" /> Trading DNA
          </button>
          <button
            onClick={() => setActiveTab("audits")}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "audits"
                ? "bg-accent text-white shadow-sm"
                : "text-muted hover:text-clean"
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5" /> Periodic Audits
          </button>
        </div>
      </div>

      {activeTab === "overview" && (
        <div className="space-y-6 animate-in fade-in-50 duration-200 min-w-0">
          <div className="card p-3 sm:p-4 rounded-2xl border border-border-solid bg-card shadow-sm flex flex-wrap items-center justify-between gap-3 w-full max-w-full min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
              <div className="flex items-center gap-1.5 text-xs text-muted font-semibold mr-1 shrink-0">
                <Filter className="h-3.5 w-3.5 text-accent" />
                <span>Filters:</span>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full min-w-0">
                {markets.map((m) => (
                  <button
                    key={m}
                    onClick={() => setSelectedMarket(m)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                      selectedMarket === m
                        ? "bg-accent text-white shadow-sm"
                        : "bg-surface text-muted hover:bg-elevated hover:text-clean border border-border-solid/40"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-border-solid hidden sm:block mx-1" />

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full min-w-0">
                {sessions.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSelectedSession(s)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                      selectedSession === s
                        ? "bg-accent text-white shadow-sm"
                        : "bg-surface text-muted hover:bg-elevated hover:text-clean border border-border-solid/40"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1 bg-surface border border-border-solid p-0.5 rounded-lg shrink-0">
              {(["ALL", "30D", "90D"] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTimeRange(range)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                    timeRange === range
                      ? "bg-accent text-white shadow-sm"
                      : "text-muted hover:text-clean"
                  }`}
                >
                  {range === "ALL" ? "All Time" : range}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <KPICard
              label="Net Realized PnL"
              value={formatAggregatedPnl(totalPnLInr)}
              subtext="Converted total"
              icon={totalPnLInr >= 0 ? <TrendingUp className="h-4 w-4 text-profit" /> : <TrendingDown className="h-4 w-4 text-loss" />}
              color={totalPnLInr >= 0 ? "text-profit" : "text-loss"}
            />
            <KPICard
              label="Win Rate"
              value={`${winRate}%`}
              subtext={`${winCount}W / ${lossCount}L`}
              icon={<Percent className="h-4 w-4 text-accent" />}
              color={Number(winRate) >= 50 ? "text-profit" : "text-loss"}
            />
            <KPICard
              label="Profit Factor"
              value={profitFactor}
              subtext="Gross Win / Loss"
              icon={<Award className="h-4 w-4 text-accent" />}
              color={Number(profitFactor) >= 1.5 ? "text-profit" : "text-clean"}
            />
            <KPICard
              label="Avg R-Multiple"
              value={`${avgRR}R`}
              subtext="Per trade return"
              icon={<Target className="h-4 w-4 text-accent" />}
              color={Number(avgRR) >= 1 ? "text-profit" : "text-clean"}
            />
            <KPICard
              label="Avg Holding Time"
              value={avgHoldingTimeFormatted}
              subtext="Entry to exit"
              icon={<Clock className="h-4 w-4 text-accent" />}
              color="text-clean"
            />
            <KPICard
              label="Current Streak"
              value={currentStreak > 0 ? `+${currentStreak} Win` : currentStreak < 0 ? `${currentStreak} Loss` : "0"}
              subtext={`Best: +${bestStreak}W`}
              icon={<Flame className="h-4 w-4 text-warn" />}
              color={currentStreak > 0 ? "text-profit" : currentStreak < 0 ? "text-loss" : "text-clean"}
            />
          </div>

          {/* Supportive Directional Equity Journey Curve (Going Up / Going Down / Breakeven + Plan-Only Ghost) */}
          <TraderJourneyCurve
            trades={filteredTrades}
            rate={usdInrRate}
            title="Cumulative Equity Growth & Direction Curve"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
              <h3 className="font-bold text-clean text-sm flex items-center gap-2">
                <Layers className="h-4 w-4 text-accent" /> Market Segment Breakdown
              </h3>
              <div className="space-y-3">
                {marketBreakdown.map((item) => (
                  <div key={item.market} className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-clean">{item.market}</span>
                      <span className={`font-mono font-bold ${item.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                        {formatAggregatedPnl(item.pnl)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>{item.trades} trade{item.trades > 1 ? "s" : ""}</span>
                      <span>Win Rate: <strong className="text-soft font-mono">{item.winRate}%</strong></span>
                    </div>
                    <div className="w-full h-1.5 bg-card rounded-full overflow-hidden">
                      <div
                        className="h-full bg-accent transition-all duration-300 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, Number(item.winRate)))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
              <h3 className="font-bold text-clean text-sm flex items-center gap-2">
                <Clock className="h-4 w-4 text-ai" /> Session Performance
              </h3>
              <div className="space-y-3">
                {sessionBreakdown.map((item) => (
                  <div key={item.session} className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-clean">{item.session} Session</span>
                      <span className={`font-mono font-bold ${item.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                        {formatAggregatedPnl(item.pnl)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>{item.trades} trade{item.trades > 1 ? "s" : ""}</span>
                      <span>Win Rate: <strong className="text-soft font-mono">{item.winRate}%</strong></span>
                    </div>
                    <div className="w-full h-1.5 bg-card rounded-full overflow-hidden">
                      <div
                        className="h-full bg-profit transition-all duration-300 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, Number(item.winRate)))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
            <h3 className="font-bold text-clean text-sm flex items-center gap-2">
              <Calendar className="h-4 w-4 text-warn" /> Day of Week Distribution
            </h3>
            {dayOfWeekBreakdown.length > 0 && (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={dayOfWeekBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} width={52} />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.3)" strokeDasharray="3 3" />
                    <RechartsTooltip
                      cursor={{ fill: "rgba(148,163,184,0.08)" }}
                      contentStyle={{
                        backgroundColor: "var(--color-card)",
                        borderColor: "var(--color-border)",
                        borderRadius: "12px",
                        fontSize: "11px",
                      }}
                      formatter={(val: any) => [formatAggregatedPnl(Number(val || 0)), "Net PnL"]}
                    />
                    <Bar dataKey="pnl" radius={[6, 6, 0, 0]} maxBarSize={42}>
                      {dayOfWeekBreakdown.map((entry, idx) => (
                        <Cell key={`dow-${idx}`} fill={entry.pnl >= 0 ? "#0bd07f" : "#ff5757"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {dayOfWeekBreakdown.map((item) => (
                <div key={item.day} className="p-3 rounded-xl border border-border-solid bg-surface text-center space-y-1.5">
                  <span className="text-xs font-bold text-clean block">{item.day}</span>
                  <span className={`text-sm font-mono font-bold block ${item.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                    {formatAggregatedPnl(item.pnl)}
                  </span>
                  <span className="text-[10px] text-muted block">{item.trades} trades · {item.winRate}% WR</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "dna" && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          {/* Top 3 Core Strengths */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="badge badge-profit">Peak Strength</span>
                <Dna className="h-4 w-4 text-profit" />
              </div>
              <div>
                <span className="text-[11px] text-dim font-medium">Most Traded Market</span>
                <p className="text-lg font-black text-clean mt-0.5">{topMarket}</p>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {totalTrades} total logged executions in current view.
              </p>
            </div>

            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="badge badge-accent">Session Dominance</span>
                <Clock className="h-4 w-4 text-accent" />
              </div>
              <div>
                <span className="text-[11px] text-dim font-medium">Top Performing Session</span>
                <p className="text-lg font-black text-clean mt-0.5">{bestSession}</p>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Generates your cleanest cumulative expectancy in INR.
              </p>
            </div>

            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="badge badge-warn">Discipline Score</span>
                <ShieldCheck className="h-4 w-4 text-warn" />
              </div>
              <div>
                <span className="text-[11px] text-dim font-medium">Rule Compliance Rate</span>
                <p className="text-lg font-black text-profit mt-0.5">{ruleFollowRate}%</p>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {rulesFollowedCount} of {totalTrades} executions obeyed plan rules.
              </p>
            </div>
          </div>

          {/* 5-Axis DNA Radar + Rule Discipline vs Emotional Leak Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-clean flex items-center gap-2">
                    <Dna className="h-4 w-4 text-ai" /> Quantitative Trader DNA Fingerprint
                  </h3>
                  <p className="text-[11px] text-muted">
                    Balance across Discipline, Win Consistency, R:R Edge, Composure &amp; Survival (0–100)
                  </p>
                </div>
                <span className="badge badge-ai text-[10px] font-mono">DNA Map</span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <RadarChart data={dnaAnalytics.radarData} outerRadius="74%">
                    <PolarGrid stroke="rgba(148,163,184,0.22)" />
                    <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: "#94a3b8", fontWeight: 600 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar
                      name="Your DNA"
                      dataKey="score"
                      stroke="#a855f7"
                      fill="#a855f7"
                      fillOpacity={0.28}
                      strokeWidth={2}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: "var(--color-card)",
                        borderColor: "var(--color-border)",
                        borderRadius: "12px",
                        fontSize: "11px",
                      }}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-clean flex items-center gap-2">
                  <HeartHandshake className="h-4 w-4 text-profit" /> Plan Discipline vs. Rule-Break Leaks
                </h3>
                <p className="text-[11px] text-muted">
                  Separates true strategy edge from emotional rule-breaking — vital clarity during tough drawdowns.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-profit/10 border border-profit/30 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-profit flex items-center justify-between">
                    <span>Followed Rules</span>
                    <span>{dnaAnalytics.followedCount} trades</span>
                  </div>
                  <div className={`text-lg font-mono font-black ${dnaAnalytics.followedPnl >= 0 ? "text-profit" : "text-loss"}`}>
                    {formatAggregatedPnl(dnaAnalytics.followedPnl)}
                  </div>
                  <div className="text-[11px] text-soft font-mono">
                    Win Rate: <strong>{dnaAnalytics.followedWinRate}%</strong>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-loss/10 border border-loss/30 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-loss flex items-center justify-between">
                    <span>Rules Broken</span>
                    <span>{dnaAnalytics.brokenCount} trades</span>
                  </div>
                  <div className={`text-lg font-mono font-black ${dnaAnalytics.brokenPnl >= 0 ? "text-profit" : "text-loss"}`}>
                    {formatAggregatedPnl(dnaAnalytics.brokenPnl)}
                  </div>
                  <div className="text-[11px] text-soft font-mono">
                    Win Rate: <strong>{dnaAnalytics.brokenWinRate}%</strong>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface border border-border/50 text-xs text-soft leading-relaxed flex items-start gap-2">
                <Sparkles className="h-4 w-4 text-ai shrink-0 mt-0.5" />
                <span>
                  {dnaAnalytics.brokenCount > 0 && dnaAnalytics.brokenPnl < 0 ? (
                    <>
                      Cutting out rule-break trades would instantly recover{" "}
                      <strong className="text-profit">{formatAggregatedPnl(Math.abs(dnaAnalytics.brokenPnl))}</strong> back to your curve. Focus on process rules before tweaking indicators.
                    </>
                  ) : dnaAnalytics.brokenCount === 0 ? (
                    <>100% rule adherence in this sample. Even if P&amp;L fluctuates short term, clean discipline keeps survival odds firmly in your favor.</>
                  ) : (
                    <>Keep tracking rule compliance diligently—every disciplined loss protects you from catastrophic tilt sessions.</>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Setup Expectancy Bar Chart + Emotion & Mistake Financial Impact */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-clean flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-accent" /> Setup / Strategy Edge Map
                  </h3>
                  <p className="text-[11px] text-muted">Where your money is actually made vs. leaked</p>
                </div>
              </div>

              {dnaAnalytics.setupList.length > 0 ? (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={dnaAnalytics.setupList} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                      <XAxis type="number" tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                      <YAxis
                        type="category"
                        dataKey="setup"
                        width={110}
                        tick={{ fontSize: 10, fill: "#cbd5e1" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine x={0} stroke="rgba(148,163,184,0.35)" />
                      <RechartsTooltip
                        cursor={{ fill: "rgba(148,163,184,0.08)" }}
                        contentStyle={{
                          backgroundColor: "var(--color-card)",
                          borderColor: "var(--color-border)",
                          borderRadius: "12px",
                          fontSize: "11px",
                        }}
                        formatter={(val: any) => [formatAggregatedPnl(Number(val || 0)), "Net PnL"]}
                      />
                      <Bar dataKey="pnl" radius={[0, 6, 6, 0]} maxBarSize={22}>
                        {dnaAnalytics.setupList.map((item, idx) => (
                          <Cell key={`stp-${idx}`} fill={item.pnl >= 0 ? "#0bd07f" : "#ff5757"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-xs text-muted">No setup data recorded yet.</p>
              )}
            </div>

            <div className="card p-5 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
              <div>
                <h3 className="text-sm font-bold text-clean flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-warn" /> Emotions &amp; Mistakes Cost Ledger
                </h3>
                <p className="text-[11px] text-muted">Exact INR impact of your recorded mental states and execution errors</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="text-[10px] uppercase font-bold text-dim tracking-wider">Top Emotions</div>
                  {dnaAnalytics.emotionList.length === 0 ? (
                    <p className="text-[11px] text-muted italic">Tag emotions in your trades to unlock mood edge stats.</p>
                  ) : (
                    dnaAnalytics.emotionList.map((e) => (
                      <div key={e.emotion} className="p-2 rounded-lg bg-surface border border-border/50 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-soft truncate pr-2">
                          {e.emotion} <span className="text-dim font-mono">({e.count})</span>
                        </span>
                        <span className={`font-mono font-bold shrink-0 ${e.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                          {formatAggregatedPnl(e.pnl)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-[10px] uppercase font-bold text-dim tracking-wider">Costliest Mistakes</div>
                  {dnaAnalytics.mistakeList.length === 0 ? (
                    <p className="text-[11px] text-muted italic">No mistakes tagged in this period.</p>
                  ) : (
                    dnaAnalytics.mistakeList.map((m) => (
                      <div key={m.mistake} className="p-2 rounded-lg bg-surface border border-border/50 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-soft truncate pr-2">
                          {m.mistake} <span className="text-dim font-mono">({m.count})</span>
                        </span>
                        <span className={`font-mono font-bold shrink-0 ${m.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                          {formatAggregatedPnl(m.pnl)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="card p-5 sm:p-6 rounded-2xl border border-border-solid bg-card shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BrainCircuit className="h-5 w-5 text-ai" />
                <h3 className="text-sm font-bold text-clean">Psychological Discipline Index</h3>
              </div>
              <p className="text-xs text-muted max-w-md">
                Measures trading calm, adherence to rules, and absence of revenge/FOMO execution loops.
              </p>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-dim block">Health Score</span>
                <span className="font-mono text-2xl font-black text-ai">{psychologyScore} / 100</span>
              </div>
              <div className="w-24 h-3 bg-surface rounded-full overflow-hidden border border-border-solid">
                <div
                  className="h-full bg-linear-to-r from-accent to-ai transition-all duration-500 rounded-full"
                  style={{ width: `${psychologyScore}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "audits" && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="card p-5 sm:p-6 rounded-2xl border border-border-solid bg-card shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-border-solid pb-3">
              <div>
                <h3 className="text-sm font-bold text-clean flex items-center gap-2">
                  <CalendarRange className="h-4 w-4 text-accent" /> Execution &amp; Survivability Audit
                </h3>
                <p className="text-xs text-muted">Deep financial, risk &amp; recovery diagnostics for the selected filter.</p>
              </div>
              <span className="badge badge-neutral text-xs font-mono font-bold">
                {totalTrades} Executions
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Gross Profit</span>
                <p className="font-mono text-base font-black text-profit">{formatAggregatedPnl(grossProfit)}</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Gross Loss</span>
                <p className="font-mono text-base font-black text-loss">-{formatAggregatedPnl(grossLoss)}</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Net Realized PnL</span>
                <p className={`font-mono text-base font-black ${totalPnLInr >= 0 ? "text-profit" : "text-loss"}`}>
                  {formatAggregatedPnl(totalPnLInr)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Profit Factor</span>
                <p className="font-mono text-base font-black text-clean">{profitFactor}</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Expectancy / Trade</span>
                <p className={`font-mono text-base font-black ${dnaAnalytics.expectancy >= 0 ? "text-profit" : "text-loss"}`}>
                  {formatAggregatedPnl(dnaAnalytics.expectancy)}
                </p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Payoff Ratio</span>
                <p className="font-mono text-base font-black text-accent">{dnaAnalytics.payoffRatio}x</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Max Drawdown</span>
                <p className="font-mono text-base font-black text-loss">-{formatAggregatedPnl(dnaAnalytics.maxDD)}</p>
              </div>
              <div className="p-3.5 rounded-xl border border-border-solid bg-surface space-y-1">
                <span className="text-[10px] uppercase font-bold text-dim">Recovery Factor</span>
                <p className="font-mono text-base font-black text-clean">{dnaAnalytics.recoveryFactor}</p>
              </div>
            </div>

            {dnaAnalytics.monthlyList.length > 0 && (
              <div className="pt-3 border-t border-border/30 space-y-2.5">
                <div className="text-xs font-bold text-clean">Monthly P&amp;L Progression</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                  {dnaAnalytics.monthlyList.map((m) => (
                    <div key={m.month} className="p-3 rounded-xl bg-surface border border-border-solid text-center space-y-1">
                      <span className="text-[11px] font-bold text-soft block">{m.month}</span>
                      <span className={`font-mono text-xs font-black block ${m.pnl >= 0 ? "text-profit" : "text-loss"}`}>
                        {formatAggregatedPnl(m.pnl)}
                      </span>
                      <span className="text-[9px] text-dim font-mono block">
                        {m.trades}T · {Math.round((m.wins / Math.max(1, m.trades)) * 100)}% WR
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function KPICard({
  label,
  value,
  subtext,
  icon,
  color,
}: {
  label: string;
  value: string;
  subtext: string;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div className="card p-4 rounded-2xl border border-border-solid bg-card shadow-sm space-y-1.5 hover:border-accent/40 transition-colors">
      <div className="flex items-center justify-between text-muted text-xs">
        <span className="text-[10px] uppercase font-bold tracking-wider">{label}</span>
        {icon}
      </div>
      <div className={`text-base sm:text-lg font-mono font-black truncate ${color}`}>
        {value}
      </div>
      <span className="text-[10px] text-dim block truncate">{subtext}</span>
    </div>
  );
}
