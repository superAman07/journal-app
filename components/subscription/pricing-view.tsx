"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { motion, AnimatePresence } from "framer-motion";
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
  AlertCircle,
  CheckCircle2,
  Send,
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
  const [qrLoading, setQrLoading] = useState(false);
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

  const normalizedUtr = useMemo(
    () => utrNumber.trim().replace(/\s+/g, "").toUpperCase(),
    [utrNumber]
  );
  const isUtrValid = /^[A-Z0-9]{8,32}$/.test(normalizedUtr);
  const showUtrHint = utrNumber.trim().length > 0 && !isUtrValid;

  useEffect(() => {
    let active = true;
    if (!upiUrl) {
      setQrDataUrl("");
      setQrLoading(false);
      return;
    }
    setQrLoading(true);
    QRCode.toDataURL(upiUrl, {
      width: 260,
      margin: 2,
      color: { dark: "#0b0f19", light: "#ffffff" },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
          setQrLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl("");
          setQrLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [upiUrl]);

  const handleCopyUpi = async () => {
    if (!upiConfig.upiId) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(upiConfig.upiId);
      } else {
        const el = document.createElement("textarea");
        el.value = upiConfig.upiId;
        el.setAttribute("readonly", "");
        el.style.position = "absolute";
        el.style.left = "-9999px";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setFeedback({ type: "err", text: "Could not copy UPI ID. Please copy it manually." });
    }
  };

  const handleSubmitUtr = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!isUtrValid) {
      setFeedback({
        type: "err",
        text: "Enter a valid 8–32 character alphanumeric UPI UTR / Transaction Reference ID.",
      });
      return;
    }
    startTransition(async () => {
      try {
        const res = await submitUtrPaymentProof({
          planId: selectedPlan,
          utrNumber: normalizedUtr,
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
      } catch {
        setFeedback({
          type: "err",
          text: "Network error submitting payment reference. Please try again.",
        });
      }
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8 pb-12 w-full min-w-0">
      {/* Hero Section */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="text-center space-y-3 pt-2 px-1"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/10 px-3.5 py-1 text-xs font-bold text-accent">
          <Sparkles className="h-3.5 w-3.5" />
          <span>TradingOS Pro &middot; Direct UPI Upgrade</span>
        </div>

        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-clean leading-tight">
          Unlock the Full Trading Desk &amp; Unlimited AI Mentor
        </h1>

        <p className="text-xs sm:text-sm md:text-base text-muted max-w-2xl mx-auto leading-relaxed">
          Trade journaling, dashboards, strategies &amp; analytics stay free forever. Upgrade to Pro for unlimited AI Coach conversations, live Angel One &amp; Dhan broker sync, full multi-format exports, and unlimited compounding goals.
        </p>

        {entitlements && (
          <div className="pt-1 flex justify-center">
            {entitlements.isPro ? (
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {entitlements.isFounder
                    ? "VIP Founder Lifetime Access Active"
                    : `Pro Active (${entitlements.plan})${
                        entitlements.expiresAtIso
                          ? ` · Valid until ${new Date(
                              entitlements.expiresAtIso
                            ).toLocaleDateString()}`
                          : ""
                      }`}
                </span>
              </div>
            ) : (
              <div className="inline-flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-card border border-border-solid px-3.5 sm:px-4 py-2 text-xs sm:text-sm text-muted shadow-xs">
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Current Plan: <strong className="text-clean">Free</strong>
                </span>
                <span className="text-dim">&middot;</span>
                <span>
                  AI Quota:{" "}
                  <strong className="text-clean">
                    {entitlements.quota.remaining}/3 left today
                  </strong>
                </span>
                {entitlements.quota.isCooldown && (
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    (Resets in {formatRemainingDuration(entitlements.quota.msUntilReset)})
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* Plan Cards with Smooth Animations */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {SUBSCRIPTION_PLAN_LIST.map((plan, idx) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <motion.button
              key={plan.id}
              type="button"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: idx * 0.06, ease: "easeOut" }}
              whileHover={{ y: -4 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => {
                setSelectedPlan(plan.id);
                setFeedback(null);
              }}
              className={`relative text-left rounded-2xl border p-5 sm:p-6 transition-colors duration-200 flex flex-col justify-between overflow-hidden min-w-0 ${
                isSelected
                  ? "border-accent bg-accent/[0.06] dark:bg-accent/10 shadow-[0_12px_32px_rgba(79,110,247,0.18)] ring-2 ring-accent/35"
                  : "border-border-solid bg-card hover:border-accent/50 hover:shadow-[0_10px_28px_rgba(15,23,42,0.08)] dark:hover:shadow-[0_10px_28px_rgba(0,0,0,0.45)]"
              }`}
            >
              {/* Animated Selected Top Accent Bar */}
              {isSelected && (
                <motion.div
                  layoutId="selectedPlanAccentBar"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute top-0 left-0 right-0 h-1 bg-linear-to-r from-accent via-ai to-accent"
                />
              )}

              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <span
                    className={`text-sm font-bold ${
                      isSelected ? "text-accent" : "text-soft"
                    }`}
                  >
                    {plan.name}
                  </span>
                  {plan.badge && (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                        plan.highlight
                          ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-1.5 pt-1 flex-wrap">
                  <span className="text-3xl sm:text-4xl font-extrabold font-mono text-clean tracking-tight">
                    ₹{plan.priceInr}
                  </span>
                  <span className="text-xs font-medium text-muted">
                    / {plan.durationDays} days
                  </span>
                </div>

                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Effective ₹{plan.effectiveMonthlyInr.toFixed(2).replace(/\.00$/, "")} / month
                </p>

                <p className="text-xs text-muted leading-relaxed">
                  {plan.tagline}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-border-solid/80 flex items-center justify-between gap-2 text-xs font-bold">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    isSelected ? "text-accent" : "text-soft"
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-accent text-white"
                    >
                      <Check className="h-2.5 w-2.5" />
                    </motion.span>
                  )}
                  {isSelected ? "Selected for UPI QR Checkout" : "Select this plan"}
                </span>
                <ArrowRight
                  className={`h-4 w-4 transition-transform duration-200 ${
                    isSelected ? "text-accent translate-x-0.5" : "text-muted"
                  }`}
                />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Free vs Pro Comparison + UPI Checkout Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Comparison */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.16 }}
          className="lg:col-span-5 rounded-2xl border border-border-solid bg-card p-5 sm:p-6 space-y-4 shadow-xs min-w-0"
        >
          <h2 className="text-base sm:text-lg font-bold text-clean flex items-center gap-2">
            <span className="h-8 w-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Crown className="h-4.5 w-4.5 text-amber-700 dark:text-amber-300" />
            </span>
            <span>What Pro Unlocks</span>
          </h2>

          <ul className="space-y-3 text-xs sm:text-sm text-soft">
            {[
              "Unlimited AI Coach & Multi-Agent Desk (no 3/day cap)",
              "AI Trading Report Card & automated Second Brain insights",
              "Angel One SmartAPI & Dhan Live Broker Auto-Sync",
              "Full Excel / CSV / PDF / JSON Journal Exports",
              "Unlimited Compounding Goals & full 1 → 134+ step checklists",
              "Priority verification & upcoming Pro modules",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-0.5 h-4.5 w-4.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Check className="h-3 w-3 text-emerald-700 dark:text-emerald-300" />
                </span>
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>

          <div className="pt-4 border-t border-border-solid text-xs text-muted space-y-1.5 leading-relaxed">
            <p className="font-bold text-clean">Free Tier Included Forever:</p>
            <p>
              Unlimited manual trade journaling, Performance DNA analytics, Strategy Playbook, 1 Compounding Goal (steps 1–15 preview), and 3 valid AI Coach messages every 24 hours (temporary AI errors never cost you a chat).
            </p>
          </div>
        </motion.div>

        {/* UPI QR + UTR Verification */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.22 }}
          className="lg:col-span-7 rounded-2xl border border-accent/35 bg-card p-5 sm:p-6 space-y-5 shadow-[0_8px_28px_rgba(79,110,247,0.08)] min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <AnimatePresence mode="wait">
                <motion.h2
                  key={planMeta.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="text-base sm:text-lg font-bold text-clean flex items-center gap-2 flex-wrap"
                >
                  <QrCode className="h-5 w-5 text-accent shrink-0" />
                  <span>
                    Pay ₹{planMeta.priceInr} via UPI ({planMeta.name})
                  </span>
                </motion.h2>
              </AnimatePresence>
              <p className="text-xs text-muted">
                Scan with PhonePe, GPay, Paytm, or BHIM &middot; Zero gateway fee &middot; Enter your 12-digit UTR below.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 border border-emerald-500/35 px-2.5 py-1 rounded-full self-start shrink-0 whitespace-nowrap">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified UPI
            </span>
          </div>

          {!upiConfig.isConfigured ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
              UPI QR details are not configured yet. Please check back shortly.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-4 border border-slate-200 shadow-sm">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={upiUrl}
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={{ duration: 0.2 }}
                    className="w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center"
                  >
                    {qrLoading ? (
                      <div className="w-full h-full rounded-xl bg-slate-100 animate-pulse flex items-center justify-center text-xs font-medium text-slate-500">
                        Generating QR...
                      </div>
                    ) : qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`UPI QR for ₹${planMeta.priceInr}`}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="w-full h-full rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-500 text-center p-2">
                        QR unavailable. Use Copy UPI ID.
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
                <p className="text-[11px] font-bold text-slate-800 mt-2 text-center break-words">
                  Pay ₹{planMeta.priceInr} to {upiConfig.payeeName}
                </p>
              </div>

              <div className="space-y-3 min-w-0">
                <div className="rounded-xl border border-border-solid bg-elevated p-3.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted mb-1">
                    UPI ID
                  </p>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <code className="text-xs sm:text-sm font-mono font-bold text-clean break-all min-w-0">
                      {upiConfig.upiId}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface hover:bg-overlay border border-border-solid text-xs font-semibold text-soft hover:text-clean shrink-0 transition-colors"
                    >
                      {copiedUpi ? (
                        <>
                          <CheckCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <a
                  href={upiUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-[0.99]"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Pay ₹{planMeta.priceInr} in UPI App</span>
                </a>

                <p className="text-[11px] text-muted leading-relaxed">
                  After payment succeeds in your UPI app, copy the{" "}
                  <strong className="text-soft">UTR / UPI Reference Number</strong>{" "}
                  (usually 12 digits) and submit it below so we can match it and activate Pro on your account.
                </p>
              </div>
            </div>
          )}

          {/* UTR Proof Submission Form */}
          {entitlements ? (
            <form
              onSubmit={handleSubmitUtr}
              className="pt-5 border-t border-border-solid space-y-4"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-clean">
                  Step 2: Submit Your Payment Reference (UTR)
                </h3>
                {utrNumber.length > 0 && (
                  <span
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                      isUtrValid
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {isUtrValid ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Valid UTR format
                      </>
                    ) : (
                      <>
                        <AlertCircle className="h-3.5 w-3.5" /> {normalizedUtr.length}/8+ chars
                      </>
                    )}
                  </span>
                )}
              </div>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium border flex items-start gap-2 ${
                    feedback.type === "ok"
                      ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-300"
                      : "bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300"
                  }`}
                >
                  {feedback.type === "ok" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-soft">
                    UTR / UPI Reference ID <span className="text-loss">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g. 435619283745"
                    className={`w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm font-mono text-clean placeholder:text-dim focus:outline-none focus:ring-2 transition-colors ${
                      showUtrHint
                        ? "border-amber-500/60 focus:ring-amber-500/30"
                        : isUtrValid
                        ? "border-emerald-500/60 focus:ring-emerald-500/30"
                        : "border-border-solid focus:border-accent focus:ring-accent/25"
                    }`}
                  />
                  {showUtrHint && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Use 8–32 letters or numbers only (found on your UPI receipt).
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-soft">
                    Your UPI ID <span className="text-dim font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={payerUpiId}
                    onChange={(e) => setPayerUpiId(e.target.value)}
                    placeholder="yourname@okicici"
                    className="w-full rounded-xl border border-border-solid bg-surface px-3.5 py-2.5 text-sm text-clean placeholder:text-dim focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-soft">
                  Note <span className="text-dim font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any helpful note for faster matching"
                  className="w-full rounded-xl border border-border-solid bg-surface px-3.5 py-2.5 text-sm text-clean placeholder:text-dim focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/25 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={isPending || !upiConfig.isConfigured}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-bold shadow-md shadow-accent/25 disabled:opacity-55 disabled:cursor-not-allowed transition-all active:scale-[0.99]"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>
                  {isPending
                    ? "Submitting Reference..."
                    : `Submit ₹${planMeta.priceInr} Payment Reference`}
                </span>
              </button>
            </form>
          ) : (
            <div className="pt-4 border-t border-border-solid flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs sm:text-sm text-muted">
                Sign in with your Google account to submit your UTR payment reference and activate Pro.
              </p>
              <Link
                href="/login?callbackUrl=/pricing"
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-bold shrink-0 shadow-sm transition-colors"
              >
                Sign in to Upgrade
              </Link>
            </div>
          )}
        </motion.div>
      </div>

      {/* User's Recent Payment Submissions */}
      {requests.length > 0 && (
        <div className="rounded-2xl border border-border-solid bg-card p-5 space-y-3 shadow-xs">
          <h3 className="text-sm font-bold text-clean">
            Your Upgrade Payment History
          </h3>
          <div className="divide-y divide-border-solid">
            {requests.map((r) => (
              <div
                key={r.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-bold text-clean">{r.plan}</span>
                  <span className="text-dim">&middot;</span>
                  <span className="font-mono font-semibold text-soft">
                    ₹{r.amountInr}
                  </span>
                  <span className="text-dim">&middot;</span>
                  <span className="text-muted">UTR:</span>
                  <code className="px-2 py-0.5 rounded-md bg-elevated border border-border-solid font-mono text-xs text-clean break-all">
                    {r.utrNumber}
                  </code>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                  {r.adminNote && (
                    <span className="text-xs text-muted">{r.adminNote}</span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      r.status === "APPROVED"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
                        : r.status === "REJECTED"
                        ? "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/35"
                        : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35"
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
