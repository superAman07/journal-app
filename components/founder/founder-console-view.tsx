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
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-card to-indigo-500/10 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-xs font-semibold text-amber-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Private Founder Console · {data.founderEmail}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {data.founderName} &middot; Command Console
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage personal UPI QR checkout settings, verify UTR payment proofs, grant/revoke Pro plans, and monitor live user activity.
          </p>
        </div>

        <button
          onClick={refreshData}
          disabled={isPending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/80 border border-border text-sm font-medium transition-colors self-start md:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${isPending ? "animate-spin" : ""}`} />
          Refresh Snapshot
        </button>
      </div>

      {statusMessage && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between ${
            statusMessage.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Total Users</span>
            <Users className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <p className="text-2xl font-bold font-mono">{data.kpis.totalUsers}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Active Pro</span>
            <Crown className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-amber-400">
            {data.kpis.activeProUsers}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Free Tier</span>
            <Users className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
          <p className="text-2xl font-bold font-mono">{data.kpis.freeUsers}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Pending UTRs</span>
            <Clock className="h-3.5 w-3.5 text-rose-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-rose-400">
            {data.kpis.pendingRequests}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Active (24h)</span>
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono text-emerald-400">
            {data.kpis.active24hCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
            <span>Approved UPI</span>
            <IndianRupee className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono">
            ₹{data.kpis.collectedRevenueInr.toLocaleString("en-IN")}
          </p>
        </div>
      </div>

      {/* Personal UPI QR Configuration */}
      <form
        onSubmit={handleSaveUpi}
        className="rounded-2xl border border-border bg-card p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <QrCode className="h-4.5 w-4.5 text-primary" />
            </div>
            <div>
              <h2 className="text-base font-semibold">
                Personal UPI QR Settings
              </h2>
              <p className="text-xs text-muted-foreground">
                Live dynamic QR codes on <span className="font-mono">/pricing</span> encode this UPI ID automatically (with exact ₹99 / ₹549 / ₹999 amount).
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full border self-start ${
              data.upiConfig.isConfigured
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : "bg-amber-500/10 text-amber-400 border-amber-500/30"
            }`}
          >
            {data.upiConfig.isConfigured ? "UPI Live" : "Set UPI ID to enable QR"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Your Personal UPI ID
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. amanvishwakarma@okaxis"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">
              Display Payee Name
            </label>
            <input
              type="text"
              value={payeeName}
              onChange={(e) => setPayeeName(e.target.value)}
              placeholder="Aman Vishwakarma"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
              required
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={isPending}
              className="w-full sm:w-auto px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors"
            >
              Save UPI Details
            </button>
          </div>
        </div>
      </form>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab("PAYMENTS")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "PAYMENTS"
              ? "bg-primary text-primary-foreground"
              : "bg-secondary/60 text-muted-foreground hover:text-foreground"
          }`}
        >
          UPI Payment Queue ({data.kpis.pendingRequests} pending)
        </button>
        <button
          onClick={() => setActiveTab("USERS")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "USERS"
              ? "bg-primary text-primary-foreground"
              : "bg-secondary/60 text-muted-foreground hover:text-foreground"
          }`}
        >
          Users & Plans ({data.users.length})
        </button>
        <button
          onClick={() => setActiveTab("ACTIVITY")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "ACTIVITY"
              ? "bg-primary text-primary-foreground"
              : "bg-secondary/60 text-muted-foreground hover:text-foreground"
          }`}
        >
          Live Activity Feed ({data.activities.length})
        </button>
      </div>

      {/* PAYMENTS QUEUE */}
      {activeTab === "PAYMENTS" && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {data.paymentRequests.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No UPI payment proof submissions yet. When traders submit a UTR reference on /pricing, it appears here for your verification.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-3 text-left">User</th>
                    <th className="px-4 py-3 text-left">Plan / Amount</th>
                    <th className="px-4 py-3 text-left">UTR / Reference</th>
                    <th className="px-4 py-3 text-left">Submitted</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {data.paymentRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-secondary/20">
                      <td className="px-4 py-3">
                        <div className="font-medium">{req.userName || "Trader"}</div>
                        <div className="text-xs text-muted-foreground">{req.userEmail}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold">{req.plan}</span>
                        <div className="text-xs font-mono text-emerald-400">
                          ₹{req.amountInr}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <code className="px-2 py-0.5 rounded bg-secondary text-xs font-mono">
                          {req.utrNumber}
                        </code>
                        {req.payerUpiId && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            From: {req.payerUpiId}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {new Date(req.createdAtIso).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            req.status === "PENDING"
                              ? "bg-amber-500/15 text-amber-300"
                              : req.status === "APPROVED"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-red-500/15 text-red-300"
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
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleReviewPayment(req.id, "REJECT")}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white text-xs font-semibold"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {req.adminNote || "Reviewed"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* USERS DIRECTORY */}
      {activeTab === "USERS" && (
        <div className="space-y-3">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user email, name, or plan..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-3 text-left">User</th>
                    <th className="px-4 py-3 text-left">Plan / Status</th>
                    <th className="px-4 py-3 text-left">Usage</th>
                    <th className="px-4 py-3 text-left">Last Active</th>
                    <th className="px-4 py-3 text-right">Manual Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-secondary/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{u.name || "Trader"}</span>
                          {u.isFounder && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              <Sparkles className="h-2.5 w-2.5" />
                              FOUNDER
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            u.isCurrentlyPro
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {u.subscriptionPlan} · {u.subscriptionStatus}
                        </span>
                        {u.subscriptionExpiresAtIso && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            Expires: {new Date(u.subscriptionExpiresAtIso).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-muted-foreground">
                        {u.tradesCount} trades · {u.goalsCount} goals · {u.chatsCount} chats
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {u.lastActiveAtIso
                          ? new Date(u.lastActiveAtIso).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {u.isFounder ? (
                          <span className="text-xs font-medium text-amber-400">
                            Lifetime VIP Protected
                          </span>
                        ) : (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "MONTHLY")}
                              className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary text-xs font-medium"
                            >
                              +1M
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "HALF_YEARLY")}
                              className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary text-xs font-medium"
                            >
                              +6M
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "YEARLY")}
                              className="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary text-xs font-medium"
                            >
                              +1Y
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "GRANT", "LIFETIME")}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-medium"
                            >
                              Lifetime
                            </button>
                            <button
                              disabled={isPending}
                              onClick={() => handleUserAction(u.id, "RESET_AI_QUOTA")}
                              title="Reset 24h AI Free Quota"
                              className="px-2 py-1 rounded-lg bg-secondary hover:bg-secondary/80 text-xs"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            {u.isCurrentlyPro && (
                              <button
                                disabled={isPending}
                                onClick={() => handleUserAction(u.id, "REVOKE")}
                                className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium"
                              >
                                Revoke
                              </button>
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
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {data.activities.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No activity events recorded yet. Actions like logins, AI chats, goals, broker syncs, and upgrade submissions appear here in real time.
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {data.activities.map((a) => (
                <div
                  key={a.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-secondary text-[11px] font-mono font-semibold shrink-0">
                      {a.action}
                    </span>
                    <span className="font-medium truncate">
                      {a.userEmail}
                    </span>
                    {a.detail && (
                      <span className="text-xs text-muted-foreground truncate">
                        — {a.detail}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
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
