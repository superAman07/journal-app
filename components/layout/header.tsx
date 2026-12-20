"use client";

import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { Plus, Sparkles, User, LogOut, ShieldCheck, Crown } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { LiveTicker } from "@/components/layout/live-ticker";
import { Logo } from "@/components/ui/logo";
import { isVipFounder } from "@/lib/auth/permissions";
import { clearAllCoachStorage } from "@/lib/utils/ai-storage";

export function Header({
  isPro = false,
  founderPath = null,
}: {
  isPro?: boolean;
  founderPath?: string | null;
} = {}) {
  const { data: session } = useSession();

  return (
    <header className="h-14 bg-surface/80 backdrop-blur-xl sticky top-0 z-30 px-4 lg:px-6 flex items-center justify-between gap-3 shadow-[0_1px_0_var(--color-border)]">
      <div className="flex items-center gap-3 min-w-0">
        <Link href="/" className="lg:hidden flex items-center gap-1.5 cursor-pointer shrink-0">
          <Logo className="h-7 max-w-35 w-auto object-contain" />
        </Link>

        <LiveTicker />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <ThemeToggle />

        <button
          onClick={() => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("open_guardrail"));
            }
          }}
          title="Trader Guardrail (Execution Discipline & Checklist)"
          className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-border-solid text-soft hover:text-clean hover:border-accent text-xs font-semibold transition-all cursor-pointer shadow-xs"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-profit" />
          <span className="hidden md:inline">Guardrail</span>
        </button>

        <Link
          href="/ai-coach"
          className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ai-muted text-ai text-xs font-semibold transition-all hover:bg-ai/20 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Coach</span>
        </Link>

        {session?.user ? (
          <>
            {isVipFounder(session.user.email) ? (
              <Link
                href={founderPath || "/pricing"}
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider bg-amber-500/10 text-amber-500 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20 select-none shadow-[0_0_12px_rgba(245,158,11,0.12)]"
                title="Open Private Founder Console"
              >
                <span>👑</span>
                <span>VIP Founder</span>
              </Link>
            ) : !isPro ? (
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors"
                title="Upgrade to TradingOS Pro"
              >
                <Crown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Go Pro</span>
              </Link>
            ) : null}

            <Link
              href="/trades/new"
              className="hidden! sm:flex btn-primary py-2! px-4! text-xs! rounded-lg! cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>New Trade</span>
            </Link>

            <div className="flex items-center gap-2 pl-1 border-l border-border/20">
              {session.user.image ? (
                <img
                  src={session.user.image}
                  alt={session.user.name || "User"}
                  className="h-8 w-8 rounded-full shrink-0"
                />
              ) : (
                <div className="h-8 w-8 rounded-full bg-accent flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {session.user.name?.charAt(0) || "U"}
                </div>
              )}
              <button
                onClick={() => {
                  clearAllCoachStorage();
                  signOut({ callbackUrl: "/login" });
                }}
                title="Sign Out"
                className="p-1.5 rounded-lg hover:bg-elevated text-dim hover:text-loss transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <Link
            href="/login"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold transition-all hover:bg-accent-hover cursor-pointer"
          >
            <User className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </Link>
        )}
      </div>
    </header>
  );
}
