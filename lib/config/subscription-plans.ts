export type SubscriptionPlanId = "MONTHLY" | "HALF_YEARLY" | "YEARLY";

export type UserRoleType = "USER" | "VIP_ADMIN";

export type SubscriptionStatusType =
  | "FREE"
  | "PENDING"
  | "ACTIVE"
  | "EXPIRED"
  | "LIFETIME";

export interface SubscriptionPlanMeta {
  id: SubscriptionPlanId;
  name: string;
  tagline: string;
  priceInr: number;
  durationDays: number;
  effectiveMonthlyInr: number;
  savingsInr: number;
  badge?: string;
  highlight?: boolean;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlanMeta> = {
  MONTHLY: {
    id: "MONTHLY",
    name: "Monthly Pro",
    tagline: "Flexible month-to-month access",
    priceInr: 99,
    durationDays: 30,
    effectiveMonthlyInr: 99,
    savingsInr: 0,
  },
  HALF_YEARLY: {
    id: "HALF_YEARLY",
    name: "Half-Yearly Pro",
    tagline: "Consistent compounding discipline for 6 months",
    priceInr: 549,
    durationDays: 180,
    effectiveMonthlyInr: 91.5,
    savingsInr: 45, // vs 6 * 99 = 594
    badge: "Save ₹45",
  },
  YEARLY: {
    id: "YEARLY",
    name: "Annual Pro",
    tagline: "Full year mastery at the lowest monthly rate",
    priceInr: 999,
    durationDays: 365,
    effectiveMonthlyInr: 83.25,
    savingsInr: 189, // vs 12 * 99 = 1188
    badge: "Best Value · Save ₹189",
    highlight: true,
  },
};

export const SUBSCRIPTION_PLAN_LIST: SubscriptionPlanMeta[] = [
  SUBSCRIPTION_PLANS.MONTHLY,
  SUBSCRIPTION_PLANS.HALF_YEARLY,
  SUBSCRIPTION_PLANS.YEARLY,
];

export const FREE_AI_CHAT_LIMIT = 3;
export const FREE_AI_WINDOW_MS = 24 * 60 * 60 * 1000;
export const FREE_MAX_ACTIVE_GOALS = 1;
export const FREE_MAX_GOAL_STEPS = 15;

export interface SubscriptionSnapshot {
  email?: string | null;
  role?: string | null;
  subscriptionPlan?: string | null;
  subscriptionStatus?: string | null;
  subscriptionExpiresAt?: Date | string | null;
}

export function isSubscriptionActive(
  snapshot: SubscriptionSnapshot,
  isFounderEmail: boolean,
  now: Date = new Date()
): boolean {
  if (isFounderEmail) return true;
  if (snapshot.role === "VIP_ADMIN") return true;

  const status = (snapshot.subscriptionStatus || "FREE").toUpperCase();
  if (status === "LIFETIME") return true;
  if (status !== "ACTIVE") return false;

  if (!snapshot.subscriptionExpiresAt) return false;
  const expiresAt =
    snapshot.subscriptionExpiresAt instanceof Date
      ? snapshot.subscriptionExpiresAt
      : new Date(snapshot.subscriptionExpiresAt);
  if (Number.isNaN(expiresAt.getTime())) return false;
  return expiresAt.getTime() > now.getTime();
}

export interface AIQuotaInput {
  aiQuotaUsed?: number | null;
  aiQuotaWindowStart?: Date | string | null;
}

export interface AIQuotaState {
  isUnlimited: boolean;
  limit: number;
  used: number;
  remaining: number;
  isCooldown: boolean;
  windowStartIso: string | null;
  resetAtIso: string | null;
  msUntilReset: number;
}

export function computeAIQuotaState(
  input: AIQuotaInput,
  isPro: boolean,
  now: Date = new Date()
): AIQuotaState {
  if (isPro) {
    return {
      isUnlimited: true,
      limit: Number.MAX_SAFE_INTEGER,
      used: 0,
      remaining: Number.MAX_SAFE_INTEGER,
      isCooldown: false,
      windowStartIso: null,
      resetAtIso: null,
      msUntilReset: 0,
    };
  }

  const nowMs = now.getTime();
  const rawWindowStart = input.aiQuotaWindowStart
    ? input.aiQuotaWindowStart instanceof Date
      ? input.aiQuotaWindowStart
      : new Date(input.aiQuotaWindowStart)
    : null;

  const windowStartMs =
    rawWindowStart && !Number.isNaN(rawWindowStart.getTime())
      ? rawWindowStart.getTime()
      : null;

  const windowExpired =
    windowStartMs === null || nowMs - windowStartMs >= FREE_AI_WINDOW_MS;

  const used = windowExpired
    ? 0
    : Math.max(0, Math.min(FREE_AI_CHAT_LIMIT, Number(input.aiQuotaUsed ?? 0)));
  const remaining = Math.max(0, FREE_AI_CHAT_LIMIT - used);
  const effectiveWindowStart = windowExpired ? null : new Date(windowStartMs!);
  const resetAt =
    effectiveWindowStart && used > 0
      ? new Date(effectiveWindowStart.getTime() + FREE_AI_WINDOW_MS)
      : null;

  return {
    isUnlimited: false,
    limit: FREE_AI_CHAT_LIMIT,
    used,
    remaining,
    isCooldown: remaining <= 0,
    windowStartIso: effectiveWindowStart ? effectiveWindowStart.toISOString() : null,
    resetAtIso: resetAt ? resetAt.toISOString() : null,
    msUntilReset: resetAt ? Math.max(0, resetAt.getTime() - nowMs) : 0,
  };
}

export function formatRemainingDuration(ms: number): string {
  if (ms <= 0) return "Ready now";
  const totalMinutes = Math.ceil(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function buildUpiPayUrl(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || "TradingOS",
    am: String(params.amountInr),
    cu: "INR",
    tn: params.note.slice(0, 64),
  });
  return `upi://pay?${qs.toString()}`;
}
