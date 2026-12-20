"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  BookOpen,
  PlusCircle,
  Image as ImageIcon,
  BarChart3,
  Dna,
  BrainCircuit,
  ShieldCheck,
  Sparkles,
  CalendarRange,
  Settings,
  ChevronLeft,
  ChevronRight,
  User as UserIcon,
  LogOut,
  Layers,
  Target,
  Crown,
} from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/ui/logo";
import { clearAllCoachStorage } from "@/lib/utils/ai-storage";

const NAV_SECTIONS = [
  {
    title: "Trading",
    items: [
      { label: "Dashboard", href: "/", icon: LayoutDashboard },
      { label: "Trade Journal", href: "/trades", icon: BookOpen },
      { label: "New Trade", href: "/trades/new", icon: PlusCircle, highlight: true },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { label: "Performance & DNA", href: "/analytics", icon: BarChart3 },
      { label: "Strategies & Playbook", href: "/strategies", icon: Layers },
      { label: "Trading Goals", href: "/goals", icon: Target },
      { label: "AI Coach", href: "/ai-coach", icon: Sparkles },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

export function Sidebar({
  isPro = false,
  founderPath = null,
}: {
  isPro?: boolean;
  founderPath?: string | null;
} = {}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={`hidden lg:flex flex-col h-screen sticky top-0 z-40 bg-surface shadow-[1px_0_0_var(--color-border)] transition-all duration-200 select-none ${
        collapsed ? "w-17" : "w-60"
      }`}
    >
      {/* Brand — Logo Image */}
      <div className={`flex items-center h-16 shrink-0 ${collapsed ? "justify-center px-2" : "px-5"}`}>
        <Link href="/" className="flex items-center gap-2 group cursor-pointer overflow-hidden">
          {collapsed ? (
            <Logo className="h-9 w-auto object-contain" collapsed={true} />
          ) : (
            <Logo className="h-11 max-w-52.5 w-auto object-contain object-left" />
          )}
        </Link>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto no-scrollbar py-3">
        {NAV_SECTIONS.map((section, sIdx) => (
          <div key={section.title} className={sIdx > 0 ? "mt-5" : ""}>
            {!collapsed && (
              <div className="px-5 mb-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-dim">
                  {section.title}
                </span>
              </div>
            )}
            <div className={collapsed ? "px-1.5 space-y-0.5" : "px-2.5 space-y-0.5"}>
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={`flex items-center gap-2.5 rounded-xl transition-all duration-150 group relative cursor-pointer ${
                      collapsed
                        ? "h-10 w-10 mx-auto justify-center"
                        : "px-3 py-2"
                    } ${
                      isActive
                        ? "bg-accent-muted text-accent font-semibold"
                        : item.highlight
                        ? "bg-accent text-white font-semibold hover:bg-accent-hover"
                        : "text-muted hover:text-soft hover:bg-elevated"
                    }`}
                  >
                    <Icon className={`h-4.5 w-4.5 shrink-0 ${isActive ? "text-accent" : item.highlight ? "text-white" : ""}`} />
                    {!collapsed && (
                      <span className="text-[13px] truncate">{item.label}</span>
                    )}
                    {isActive && !collapsed && (
                      <div className="absolute right-2.5 h-1.5 w-1.5 rounded-full bg-accent" />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {/* Upgrade / Founder Console System Links */}
        <div className="mt-5">
          {!collapsed && (
            <div className="px-5 mb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-dim">
                Membership
              </span>
            </div>
          )}
          <div className={collapsed ? "px-1.5 space-y-0.5" : "px-2.5 space-y-0.5"}>
            <Link
              href="/pricing"
              title={collapsed ? (isPro ? "Pro Membership" : "Upgrade to Pro") : undefined}
              className={`flex items-center gap-2.5 rounded-xl transition-all duration-150 group relative cursor-pointer ${
                collapsed ? "h-10 w-10 mx-auto justify-center" : "px-3 py-2"
              } ${
                pathname.startsWith("/pricing")
                  ? "bg-accent-muted text-accent font-semibold"
                  : isPro
                  ? "text-emerald-700 dark:text-emerald-300 hover:bg-elevated font-semibold"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25 font-semibold border border-amber-500/35"
              }`}
            >
              <Crown className="h-4.5 w-4.5 shrink-0" />
              {!collapsed && (
                <span className="text-[13px] truncate">
                  {isPro ? "Pro Plan Active" : "Upgrade to Pro"}
                </span>
              )}
            </Link>

            {founderPath && (
              <Link
                href={founderPath}
                title={collapsed ? "Founder Console" : undefined}
                className={`flex items-center gap-2.5 rounded-xl transition-all duration-150 group relative cursor-pointer ${
                  collapsed ? "h-10 w-10 mx-auto justify-center" : "px-3 py-2"
                } ${
                  pathname.startsWith("/console")
                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold border border-amber-500/35"
                    : "text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 font-medium"
                }`}
              >
                <ShieldCheck className="h-4.5 w-4.5 shrink-0" />
                {!collapsed && (
                  <span className="text-[13px] truncate">Founder Console</span>
                )}
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Collapse controls — NO border lines */}
      <div className="px-3 py-2 flex items-center justify-between">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="w-full flex items-center justify-center h-8 rounded-lg hover:bg-elevated text-dim hover:text-muted transition-all cursor-pointer"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Profile / Live Auth State — NO border lines */}
      <div className={`${collapsed ? "p-2" : "p-3"}`}>
        {session?.user ? (
          <div className={`flex items-center ${collapsed ? "justify-center" : "justify-between"} gap-2`}>
            <div className="flex items-center gap-2.5 min-w-0">
              {session.user.image ? (
                <img
                  src={session.user.image}
                  alt={session.user.name || "User"}
                  className="h-8 w-8 rounded-full shrink-0"
                />
              ) : (
                <div className="h-8 w-8 rounded-full bg-accent flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {session.user.name?.charAt(0) || "T"}
                </div>
              )}
              {!collapsed && (
                <div className="truncate">
                  <p className="text-xs font-semibold text-soft truncate">{session.user.name || "Trader"}</p>
                  <p className="text-[10px] text-dim truncate">{session.user.email}</p>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                onClick={() => {
                  clearAllCoachStorage();
                  signOut({ callbackUrl: "/login" });
                }}
                title="Sign out"
                className="p-1.5 rounded-lg hover:bg-elevated text-dim hover:text-loss transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <Link
            href="/login"
            className={`flex items-center gap-2.5 rounded-xl transition-all hover:bg-elevated cursor-pointer ${
              collapsed ? "h-10 w-10 mx-auto justify-center" : "p-2.5"
            }`}
          >
            <div className="h-8 w-8 rounded-full bg-elevated flex items-center justify-center text-muted shrink-0">
              <UserIcon className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <p className="text-xs font-semibold text-soft truncate">Sign In</p>
                <p className="text-[10px] text-dim truncate">Google OAuth</p>
              </div>
            )}
          </Link>
        )}
      </div>
    </aside>
  );
}
