"use client";

import React from "react";
import Link from "next/link";
import { Crown, X, Sparkles, Check } from "lucide-react";

interface ProUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
}

export function ProUpgradeModal({
  open,
  onClose,
  title = "Unlock TradingOS Pro",
  description = "This professional feature is reserved for Pro members and VIP Founder accounts.",
}: ProUpgradeModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-110 flex items-center justify-center p-4 bg-black/60 dark:bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-card p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Crown className="h-5 w-5 text-amber-700 dark:text-amber-300" />
            </div>
            <div>
              <h3 className="text-base font-bold text-clean">{title}</h3>
              <p className="text-xs text-muted">
                Starting at ₹99/mo &middot; Save more on 6M &amp; Annual
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-elevated text-muted hover:text-clean cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-soft leading-relaxed">
          {description}
        </p>

        <div className="rounded-xl bg-elevated border border-border-solid p-3.5 space-y-2 text-xs text-soft">
          {[
            "Unlimited AI Coach & Multi-Agent Psychology Desk",
            "AI Report Cards & Automated Second Brain Recall",
            "Live Angel One SmartAPI & Dhan Broker Auto-Sync",
            "Multi-Format Journal Export (Excel, CSV, PDF, JSON)",
            "Unlimited Compounding Goals & full 1 → 134+ checklists",
          ].map((feat) => (
            <div key={feat} className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span>{feat}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-border-solid bg-elevated hover:bg-overlay text-xs font-semibold text-soft hover:text-clean cursor-pointer"
          >
            Maybe Later
          </button>
          <Link
            href="/pricing"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-sm transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Upgrade via UPI QR (₹99+)
          </Link>
        </div>
      </div>
    </div>
  );
}
