"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  Check,
  Crown,
  QrCode,
  Sparkles,
  Copy,
  CheckCheck,
  ArrowRight,
  Clock,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  buildUpiPayUrl,
  formatRemainingDuration,
  SUBSCRIPTION_PLAN_LIST,
  SUBSCRIPTION_PLANS,
  SubscriptionPlanId,
} from "@/lib/config/subscription-plans";
import {
  submitUtrPaymentProof,
  UserPaymentRequestDTO,
} from "@/lib/actions/subscription-actions";
import type {
  PlatformUpiConfig,
  UserEntitlements,
} from "@/lib/services/subscription-service";

interface PricingViewProps {
  initialData: {
    entitlements: UserEntitlements | null;
    upiConfig: PlatformUpiConfig;
    requests: UserPaymentRequestDTO[];
  };
}

export function PricingView({ initialData }: PricingViewProps) {
  const { entitlements, upiConfig } = initialData;
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>("YEARLY");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [payerUpiId, setPayerUpiId] = useState("");
  const [notes, setNotes] = useState("");
  const [requests, setRequests] = useState<UserPaymentRequestDTO[]>(
    initialData.requests
  );
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const planMeta = SUBSCRIPTION_PLANS[selectedPlan];
  const upiUrl = upiConfig.isConfigured
    ? buildUpiPayUrl({
        upiId: upiConfig.upiId,
        payeeName: upiConfig.payeeName,
        amountInr: planMeta.priceInr,
        note: `TradingOS ${planMeta.id} (${entitlements?.email || "Pro"})`,
      })
    : "";

  useEffect(() => {
    let active = true;
    if (!upiUrl) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(upiUrl, {
      width: 240,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [upiUrl]);

  const handleCopyUpi = () => {
    if (!upiConfig.upiId) return;
    navigator.clipboard?.writeText(upiConfig.upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleSubmitUtr = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await submitUtrPaymentProof({
        planId: selectedPlan,
        utrNumber,
        payerUpiId,
        notes,
      });
      setFeedback({ type: res.success ? "ok" : "err", text: res.message });
      if (res.success && res.request) {
        setRequests((prev) => [res.request!, ...prev]);
        setUtrNumber("");
        setPayerUpiId("");
        setNotes("");
      }
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Top Hero */}
      <div className="text-center space-y-3 pt-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
          <Sparkles className="h-3.5 w-3.5" />
          TradingOS Pro · Direct UPI Upgrade
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
          Unlock the Full Trading Desk &amp; Unlimited AI Mentor
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
          Trade journaling, dashboards, strategies &amp; analytics stay free forever. Upgrade to Pro for unlimited AI Coach conversations, live Angel One &amp; Dhan broker sync, full multi-format exports, and unlimited compounding goals.
        </p>

        {entitlements && (
          <div className="pt-2 flex justify-center">
            {entitlements.isPro ? (
              <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-sm font-medium text-emerald-300">
                <Crown className="h-4 w-4 text-amber-400" />
                {entitlements.isFounder
                  ? "VIP Founder Lifetime Access Active"
                  : `Pro Active (${entitlements.plan})${
                      entitlements.expiresAtIso
                        ? ` · Valid until ${new Date(
                            entitlements.expiresAtIso
                          ).toLocaleDateString()}`
                        : ""
                    }`}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-xl bg-secondary border border-border px-4 py-2 text-xs sm:text-sm text-muted-foreground">
                <Clock className="h-4 w-4 text-amber-400" />
                Current Plan: <strong className="text-foreground">Free</strong> &middot; AI Quota:{" "}
                <strong className="text-foreground">
                  {entitlements.quota.remaining}/3 left today
                </strong>
                {entitlements.quota.isCooldown && (
                  <span className="text-amber-400">
                    (Resets in {formatRemainingDuration(entitlements.quota.msUntilReset)})
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {SUBSCRIPTION_PLAN_LIST.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlan(plan.id)}
              className={`text-left rounded-2xl border p-5 sm:p-6 transition-all flex flex-col justify-between ${
                isSelected
                  ? "border-primary bg-primary/10 shadow-lg shadow-primary/10 ring-1 ring-primary"
                  : "border-border bg-card hover:border-border/80 hover:bg-secondary/30"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-sm font-semibold text-muted-foreground">
                    {plan.name}
                  </span>
                  {plan.badge && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        plan.highlight
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-bold font-mono">
                    ₹{plan.priceInr}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    / {plan.durationDays} days
                  </span>
                </div>
                <p className="text-xs text-emerald-400 font-medium mt-1">
                  Effective ₹{plan.effectiveMonthlyInr.toFixed(2).replace(/\.00$/, "")} / month
                </p>
                <p className="text-xs text-muted-foreground mt-2">
                  {plan.tagline}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-border/60 flex items-center justify-between text-xs font-semibold">
                <span className={isSelected ? "text-primary" : "text-muted-foreground"}>
                  {isSelected ? "Selected for UPI QR Checkout" : "Select this plan"}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Free vs Pro Comparison + UPI Checkout Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Comparison */}
        <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-400" />
            What Pro Unlocks
          </h2>
          <ul className="space-y-2.5 text-sm">
            {[
              "Unlimited AI Coach & Multi-Agent Desk (no 3/day cap)",
              "AI Trading Report Card & automated Second Brain insights",
              "Angel One SmartAPI & Dhan Live Broker Auto-Sync",
              "Full Excel / CSV / PDF / JSON Journal Exports",
              "Unlimited Compounding Goals & full 1 → 134+ step checklists",
              "Priority founder verification & feature access",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="pt-3 border-t border-border/60 text-xs text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">Free Tier Included Forever:</p>
            <p>
              Unlimited manual trade journaling, Performance DNA analytics, Strategy Playbook, 1 Compounding Goal (steps 1–15 preview), and 3 valid AI Coach messages every 24 hours (temporary AI errors never cost you a chat).
            </p>
          </div>
        </div>

        {/* UPI QR + UTR Verification */}
        <div className="lg:col-span-7 rounded-2xl border border-primary/30 bg-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <QrCode className="h-5 w-5 text-primary" />
                Pay ₹{planMeta.priceInr} via UPI ({planMeta.name})
              </h2>
              <p className="text-xs text-muted-foreground">
                Scan with PhonePe, GPay, Paytm, or BHIM &middot; Zero gateway fee &middot; Enter your 12-digit UTR below.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full self-start">
              <ShieldCheck className="h-3.5 w-3.5" />
              Founder Verified
            </span>
          </div>

          {!upiConfig.isConfigured ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
              UPI QR details are not configured yet. Please check back shortly or contact the founder.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-4 border border-border shadow-inner">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR for ₹${planMeta.priceInr}`}
                    className="w-44 h-44 object-contain"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-slate-500">
                    Generating QR...
                  </div>
                )}
                <p className="text-[11px] font-semibold text-slate-700 mt-2">
                  Pay ₹{planMeta.priceInr} to {upiConfig.payeeName}
                </p>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-border bg-secondary/40 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">
                    UPI ID
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-xs sm:text-sm font-mono font-semibold truncate">
                      {upiConfig.upiId}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary/80 text-xs font-medium shrink-0"
                    >
                      {copiedUpi ? (
                        <>
                          <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <a
                  href={upiUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
                >
                  <Smartphone className="h-4 w-4" />
                  Pay ₹{planMeta.priceInr} in UPI App
                </a>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  After payment succeeds in your UPI app, copy the <strong>UTR / UPI Reference Number</strong> (e.g. 12 digits) and submit it below so we can match it in our statement and activate Pro.
                </p>
              </div>
            </div>
          )}

          {/* UTR Proof Submission Form */}
          {entitlements ? (
            <form
              onSubmit={handleSubmitUtr}
              className="pt-4 border-t border-border/70 space-y-3"
            >
              <h3 className="text-sm font-semibold">
                Step 2: Submit Your Payment Reference (UTR)
              </h3>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border ${
                    feedback.type === "ok"
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                      : "bg-red-500/10 border-red-500/30 text-red-300"
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    UTR / UPI Reference ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g. 435619283745"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    Your UPI ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={payerUpiId}
                    onChange={(e) => setPayerUpiId(e.target.value)}
                    placeholder="yourname@okicici"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-muted-foreground mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any helpful note for faster matching"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <button
                type="submit"
                disabled={isPending || !upiConfig.isConfigured}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold disabled:opacity-50 transition-colors"
              >
                {isPending
                  ? "Submitting..."
                  : `Submit ₹${planMeta.priceInr} Payment Reference`}
              </button>
            </form>
          ) : (
            <div className="pt-4 border-t border-border/70 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Sign in with your Google account to submit your UTR payment reference and activate Pro.
              </p>
              <Link
                href="/login?callbackUrl=/pricing"
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold shrink-0"
              >
                Sign in to Upgrade
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* User's Recent Payment Submissions */}
      {requests.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <h3 className="text-sm font-semibold">Your Upgrade Payment History</h3>
          <div className="divide-y divide-border/60">
            {requests.map((r) => (
              <div
                key={r.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div>
                  <span className="font-semibold">{r.plan}</span> &middot;{" "}
                  <span className="font-mono">₹{r.amountInr}</span> &middot; UTR:{" "}
                  <code className="px-1.5 py-0.5 rounded bg-secondary font-mono text-xs">
                    {r.utrNumber}
                  </code>
                </div>
                <div className="flex items-center gap-3">
                  {r.adminNote && (
                    <span className="text-xs text-muted-foreground">
                      {r.adminNote}
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      r.status === "APPROVED"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : r.status === "REJECTED"
                        ? "bg-red-500/15 text-red-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
