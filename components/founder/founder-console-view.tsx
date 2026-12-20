"use client";

import React, { useState, useTransition } from "react";
import {
  ShieldCheck,
  Users,
  Crown,
  Clock,
  IndianRupee,
  QrCode,
  CheckCircle2,
  XCircle,
  Activity,
  RefreshCw,
  Search,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import {
  FounderConsoleSnapshot,
  manageUserSubscription,
  reviewPaymentRequest,
  updateFounderUpiConfig,
  getFounderConsoleData,
} from "@/lib/actions/founder-actions";
import { SubscriptionPlanId } from "@/lib/config/subscription-plans";

interface FounderConsoleViewProps {
  initialData: FounderConsoleSnapshot;
}

export function FounderConsoleView({ initialData }: FounderConsoleViewProps) {
  const [data, setData] = useState<FounderConsoleSnapshot>(initialData);
  const [upiId, setUpiId] = useState(initialData.upiConfig.upiId);
  const [payeeName, setPayeeName] = useState(initialData.upiConfig.payeeName);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<"PAYMENTS" | "USERS" | "ACTIVITY">(
    initialData.kpis.pendingRequests > 0 ? "PAYMENTS" : "USERS"
  );
  const [isPending, startTransition] = useTransition();

  const refreshData = () => {
    startTransition(async () => {
      try {
        const fresh = await getFounderConsoleData();
        setData(fresh);
      } catch (e: any) {
        setStatusMessage({ type: "err", text: e?.message || "Refresh failed." });
      }
    });
  };

  const handleSaveUpi = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    startTransition(async () => {
      const res = await updateFounderUpiConfig({ upiId, payeeName });
      setStatusMessage({ type: res.success ? "ok" : "err", text: res.message });
      if (res.success) {
        const fresh = await getFounderConsoleData();
        setData(fresh);
      }
    });
  };

  const handleReviewPayment = (requestId: string, decision: "APPROVE" | "REJECT") => {
    setStatusMessage(null);
    startTransition(async () => {
      const res = await reviewPaymentRequest({ requestId, decision });
      setStatusMessage({ type: res.success ? "ok" : "err", text: res.message });
      if (res.success) {
        const fresh = await getFounderConsoleData();
        setData(fresh);
      }
    });
  };

  const handleUserAction = (
    targetUserId: string,
    action: "GRANT" | "REVOKE" | "RESET_AI_QUOTA",
    planId?: SubscriptionPlanId | "LIFETIME"
  ) => {
    setStatusMessage(null);
    setConfirmRevokeId(null);
    startTransition(async () => {
      const res = await manageUserSubscription({ targetUserId, action, planId });
      setStatusMessage({ type: res.success ? "ok" : "err", text: res.message });
      if (res.success) {
        const fresh = await getFounderConsoleData();
        setData(fresh);
      }
    });
  };

  const filteredUsers = data.users.filter((u) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      (u.name || "").toLowerCase().includes(q) ||
      u.subscriptionPlan.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto w-full min-w-0 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-500/35 bg-linear-to-br from-amber-500/12 via-card to-accent/10 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/15 border border-amber-500/35 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-300 max-w-full">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Private Founder Console · {data.founderEmail}</span>
          </div>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-clean">
            {data.founderName} &middot; Command Console
          </h1>
          <p className="text-xs sm:text-sm text-muted">
            Manage personal UPI QR checkout settings, verify UTR payment proofs, grant/revoke Pro plans, and monitor live user activity.
          </p>
        </div>

        <button
          onClick={refreshData}
          disabled={isPending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-elevated hover:bg-overlay border border-border-solid text-soft hover:text-clean text-xs sm:text-sm font-semibold transition-colors self-start md:self-auto shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
          <span>Refresh Snapshot</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-medium border flex items-center justify-between gap-2 ${
            statusMessage.type === "ok"
              ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-300"
              : "bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300"
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-xs font-bold opacity-80 hover:opacity-100 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Total Users</span>
            <Users className="h-3.5 w-3.5 text-sky-700 dark:text-sky-400" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-clean">
            {data.kpis.totalUsers}
          </p>
        </div>
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Active Pro</span>
            <Crown className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-amber-700 dark:text-amber-400">
            {data.kpis.activeProUsers}
          </p>
        </div>
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Free Tier</span>
            <Users className="h-3.5 w-3.5 text-muted" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-clean">
            {data.kpis.freeUsers}
          </p>
        </div>
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Pending UTRs</span>
            <Clock className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-rose-700 dark:text-rose-400">
            {data.kpis.pendingRequests}
          </p>
        </div>
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Active (24h)</span>
            <Activity className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-700 dark:text-emerald-400">
            {data.kpis.active24hCount}
          </p>
        </div>
        <div className="rounded-xl border border-border-solid bg-card p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted mb-1">
            <span>Approved UPI</span>
            <IndianRupee className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="text-xl sm:text-2xl font-extrabold font-mono text-clean">
            ₹{data.kpis.collectedRevenueInr.toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Personal UPI QR Configuration */}
      <form
        onSubmit={handleSaveUpi}
        className="rounded-2xl border border-border-solid bg-card p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-accent/12 border border-accent/25 flex items-center justify-center shrink-0">
              <QrCode className="h-4.5 w-4.5 text-accent" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-clean">
                Personal UPI QR Settings
              </h2>
              <p className="text-xs text-muted">
                Dynamic QR codes on <span className="font-mono text-soft">/pricing</span> encode this UPI ID automatically (with exact ₹99 / ₹549 / ₹999 amount).
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full border self-start shrink-0 ${
              data.upiConfig.isConfigured
                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                : "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/35"
            }`}
          >
            {data.upiConfig.isConfigured ? "UPI Live" : "Set UPI ID to enable QR"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-soft mb-1">
              Your Personal UPI ID
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yourname@okaxis"
              className="w-full rounded-xl border border-border-solid bg-surface px-3.5 py-2.5 text-sm font-mono text-clean placeholder:text-dim focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-soft mb-1">
              Display Payee Name
            </label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              placeholder="TradingOS or your name"
              className="w-full rounded-xl border border-border-solid bg-surface px-3.5 py-2.5 text-sm text-clean placeholder:text-dim focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
              required
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={isPending}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-60"
            >
              Save UPI Details
            </button>
          </div>
        </div>
      </form>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border-solid pb-2.5 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab("PAYMENTS")}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === "PAYMENTS"
              ? "bg-accent text-white shadow-sm"
              : "bg-elevated border border-border-solid text-soft hover:text-clean"
          }`}
        >
          UPI Payment Queue ({data.kpis.pendingRequests} pending)
        </button>
        <button
          onClick={() => setActiveTab("USERS")}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === "USERS"
              ? "bg-accent text-white shadow-sm"
              : "bg-elevated border border-border-solid text-soft hover:text-clean"
          }`}
        >
          Users &amp; Plans ({data.users.length})
        </button>
        <button
          onClick={() => setActiveTab("ACTIVITY")}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
            activeTab === "ACTIVITY"
              ? "bg-accent text-white shadow-sm"
              : "bg-elevated border border-border-solid text-soft hover:text-clean"
          }`}
        >
          Live Activity Feed ({data.activities.length})
        </button>
      </div>

      {/* PAYMENTS QUEUE */}
      {activeTab === "PAYMENTS" && (
        <div className="rounded-2xl border border-border-solid bg-card overflow-hidden shadow-xs">
          {data.paymentRequests.length === 0 ? (
            <div className="p-8 sm:p-10 text-center text-xs sm:text-sm text-muted">
              No UPI payment proof submissions yet. When traders submit a UTR reference on /pricing, it appears here for verification.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-border-solid">
                {data.paymentRequests.map((req) => (
                  <div key={req.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-clean text-sm truncate">
                          {req.userName || "Trader"}
                        </div>
                        <div className="text-xs text-muted truncate">{req.userEmail}</div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                          req.status === "PENDING"
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35"
                            : req.status === "APPROVED"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                            : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-clean">{req.plan}</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        ₹{req.amountInr}
                      </span>
                      <code className="px-2 py-0.5 rounded bg-elevated border border-border-solid font-mono text-clean break-all">
                        {req.utrNumber}
                      </code>
                    </div>
                    {req.payerUpiId && (
                      <div className="text-[11px] text-muted">From: {req.payerUpiId}</div>
                    )}
                    <div className="text-[11px] text-dim">
                      {new Date(req.createdAtIso).toLocaleString()}
                    </div>
                    {req.status === "PENDING" && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          disabled={isPending}
                          onClick={() => handleReviewPayment(req.id, "APPROVE")}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          disabled={isPending}
                          onClick={() => handleReviewPayment(req.id, "REJECT")}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead className="bg-elevated text-xs uppercase text-muted border-b border-border-solid">
                    <tr>
                      <th className="px-4 py-3 text-left font-bold">User</th>
                      <th className="px-4 py-3 text-left font-bold">Plan / Amount</th>
                      <th className="px-4 py-3 text-left font-bold">UTR / Reference</th>
                      <th className="px-4 py-3 text-left font-bold">Submitted</th>
                      <th className="px-4 py-3 text-left font-bold">Status</th>
                      <th className="px-4 py-3 text-right font-bold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-solid">
                    {data.paymentRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-elevated/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-clean">{req.userName || "Trader"}</div>
                          <div className="text-xs text-muted">{req.userEmail}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-clean">{req.plan}</span>
                          <div className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            ₹{req.amountInr}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <code className="px-2 py-0.5 rounded bg-elevated border border-border-solid text-xs font-mono text-clean">
                            {req.utrNumber}
                          </code>
                          {req.payerUpiId && (
                            <div className="text-[11px] text-muted mt-0.5">
                              From: {req.payerUpiId}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted">
                          {new Date(req.createdAtIso).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                              req.status === "PENDING"
                                ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35"
                                : req.status === "APPROVED"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                                : "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35"
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {req.status === "PENDING" ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                disabled={isPending}
                                onClick={() => handleReviewPayment(req.id, "APPROVE")}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Approve
                              </button>
                              <button
                                disabled={isPending}
                                onClick={() => handleReviewPayment(req.id, "REJECT")}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">
                              {req.adminNote || "Reviewed"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* USERS DIRECTORY */}
      {activeTab === "USERS" && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user email, name, or plan..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-border-solid bg-card text-sm text-clean placeholder:text-dim focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
            />
          </div>

          <div className="rounded-2xl border border-border-solid bg-card overflow-hidden shadow-xs">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-border-solid">
              {filteredUsers.map((u) => (
                <div key={u.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-clean text-sm truncate">
                          {u.name || "Trader"}
                        </span>
                        {u.isFounder && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                            <Sparkles className="h-2.5 w-2.5" /> FOUNDER
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted truncate">{u.email}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                        u.isCurrentlyPro
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                          : "bg-elevated text-muted border-border-solid"
                      }`}
                    >
                      {u.subscriptionPlan}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-muted">
                    {u.tradesCount} trades · {u.goalsCount} goals · {u.chatsCount} chats
                  </div>
                  {!u.isFounder && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        disabled={isPending}
                        onClick={() => handleUserAction(u.id, "GRANT", "MONTHLY")}
                        className="px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                      >
                        +1M
                      </button>
                      <button
                        disabled={isPending}
                        onClick={() => handleUserAction(u.id, "GRANT", "HALF_YEARLY")}
                        className="px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                      >
                        +6M
                      </button>
                      <button
                        disabled={isPending}
                        onClick={() => handleUserAction(u.id, "GRANT", "YEARLY")}
                        className="px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                      >
                        +1Y
                      </button>
                      <button
                        disabled={isPending}
                        onClick={() => handleUserAction(u.id, "GRANT", "LIFETIME")}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-xs font-bold"
                      >
                        Lifetime
                      </button>
                      <button
                        disabled={isPending}
                        onClick={() => handleUserAction(u.id, "RESET_AI_QUOTA")}
                        className="px-2.5 py-1.5 rounded-lg bg-elevated border border-border-solid text-soft text-xs inline-flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" /> Reset AI
                      </button>
                      {u.isCurrentlyPro && (
                        confirmRevokeId === u.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "REVOKE")}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                            >
                              Confirm Revoke
                            </button>
                            <button
                              onClick={() => setConfirmRevokeId(null)}
                              className="px-2 py-1.5 rounded-lg bg-elevated text-soft text-xs"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            disabled={isPending}
                            onClick={() => setConfirmRevokeId(u.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 text-xs font-bold"
                          >
                            Revoke
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm min-w-[740px]">
                <thead className="bg-elevated text-xs uppercase text-muted border-b border-border-solid">
                  <tr>
                    <th className="px-4 py-3 text-left font-bold">User</th>
                    <th className="px-4 py-3 text-left font-bold">Plan / Status</th>
                    <th className="px-4 py-3 text-left font-bold">Usage</th>
                    <th className="px-4 py-3 text-left font-bold">Last Active</th>
                    <th className="px-4 py-3 text-right font-bold">Manual Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-solid">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-elevated/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-clean">{u.name || "Trader"}</span>
                          {u.isFounder && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                              <Sparkles className="h-2.5 w-2.5" />
                              FOUNDER
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            u.isCurrentlyPro
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                              : "bg-elevated text-muted border-border-solid"
                          }`}
                        >
                          {u.subscriptionPlan} · {u.subscriptionStatus}
                        </span>
                        {u.subscriptionExpiresAtIso && (
                          <div className="text-[11px] text-muted mt-0.5">
                            Expires: {new Date(u.subscriptionExpiresAtIso).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-muted">
                        {u.tradesCount} trades · {u.goalsCount} goals · {u.chatsCount} chats
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {u.lastActiveAtIso
                          ? new Date(u.lastActiveAtIso).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {u.isFounder ? (
                          <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                            Lifetime VIP Protected
                          </span>
                        ) : (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "MONTHLY")}
                              className="px-2.5 py-1 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                            >
                              +1M
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "HALF_YEARLY")}
                              className="px-2.5 py-1 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                            >
                              +6M
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "YEARLY")}
                              className="px-2.5 py-1 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent text-xs font-bold"
                            >
                              +1Y
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "LIFETIME")}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-xs font-bold"
                            >
                              Lifetime
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "RESET_AI_QUOTA")}
                              title="Reset 24h AI Free Quota"
                              className="px-2 py-1 rounded-lg bg-elevated hover:bg-overlay border border-border-solid text-soft text-xs"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            {u.isCurrentlyPro && (
                              confirmRevokeId === u.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    disabled={isPending}
                                    onClick={() => handleUserAction(u.id, "REVOKE")}
                                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmRevokeId(null)}
                                    className="px-2 py-1 rounded-lg bg-elevated text-soft text-xs"
                                  >
                                    No
                                  </button>
                                </span>
                              ) : (
                                <button
                                  disabled={isPending}
                                  onClick={() => setConfirmRevokeId(u.id)}
                                  className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-700 dark:text-red-300 text-xs font-bold"
                                >
                                  Revoke
                                </button>
                              )
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVITY FEED */}
      {activeTab === "ACTIVITY" && (
        <div className="rounded-2xl border border-border-solid bg-card overflow-hidden shadow-xs">
          {data.activities.length === 0 ? (
            <div className="p-8 sm:p-10 text-center text-xs sm:text-sm text-muted">
              No activity events recorded yet. Actions like logins, AI chats, goals, broker syncs, and upgrade submissions appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-border-solid">
              {data.activities.map((a) => (
                <div
                  key={a.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs sm:text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-elevated border border-border-solid text-[11px] font-mono font-bold text-clean shrink-0">
                      {a.action}
                    </span>
                    <span className="font-semibold text-soft truncate">
                      {a.userEmail}
                    </span>
                    {a.detail && (
                      <span className="text-xs text-muted truncate">
                        — {a.detail}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-dim shrink-0">
                    {new Date(a.createdAtIso).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
