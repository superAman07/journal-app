import { prisma } from "@/lib/prisma";
import { isVipFounder } from "@/lib/auth/permissions";
import {
  AIQuotaState,
  computeAIQuotaState,
  FREE_AI_CHAT_LIMIT,
  FREE_AI_WINDOW_MS,
  isSubscriptionActive,
} from "@/lib/config/subscription-plans";

const DEFAULT_FOUNDER_DESK_KEY = "aman-vishwakarma-7x9k";

export function getFounderDeskKey(): string {
  const envKey = process.env.FOUNDER_DESK_KEY?.trim();
  return envKey && envKey.length >= 6 ? envKey : DEFAULT_FOUNDER_DESK_KEY;
}

export function getFounderDeskPath(email?: string | null): string | null {
  if (!isVipFounder(email)) return null;
  return `/console/${getFounderDeskKey()}`;
}

export interface UserEntitlements {
  userId: string;
  email: string;
  name: string | null;
  role: string;
  isFounder: boolean;
  isPro: boolean;
  plan: string;
  status: string;
  startedAtIso: string | null;
  expiresAtIso: string | null;
  quota: AIQuotaState;
}

export async function getUserEntitlements(
  userId: string
): Promise<UserEntitlements | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      subscriptionPlan: true,
      subscriptionStatus: true,
      subscriptionStartedAt: true,
      subscriptionExpiresAt: true,
      aiQuotaUsed: true,
      aiQuotaWindowStart: true,
    },
  });

  if (!user) return null;

  const now = new Date();
  const isFounder = isVipFounder(user.email);

  // Ensure founder account stays permanently synced as VIP_ADMIN + LIFETIME
  if (
    isFounder &&
    (user.role !== "VIP_ADMIN" ||
      user.subscriptionStatus !== "LIFETIME" ||
      user.subscriptionPlan !== "LIFETIME")
  ) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        role: "VIP_ADMIN",
        subscriptionPlan: "LIFETIME",
        subscriptionStatus: "LIFETIME",
        subscriptionExpiresAt: null,
      },
    });
    user.role = "VIP_ADMIN";
    user.subscriptionPlan = "LIFETIME";
    user.subscriptionStatus = "LIFETIME";
    user.subscriptionExpiresAt = null;
  }

  // Expire elapsed paid subscriptions cleanly
  let status = user.subscriptionStatus;
  if (
    !isFounder &&
    status === "ACTIVE" &&
    user.subscriptionExpiresAt &&
    user.subscriptionExpiresAt.getTime() <= now.getTime()
  ) {
    await prisma.user.update({
      where: { id: user.id },
      data: { subscriptionStatus: "EXPIRED" },
    });
    status = "EXPIRED";
  }

  const isPro = isSubscriptionActive(
    {
      email: user.email,
      role: user.role,
      subscriptionPlan: user.subscriptionPlan,
      subscriptionStatus: status,
      subscriptionExpiresAt: user.subscriptionExpiresAt,
    },
    isFounder,
    now
  );

  const quota = computeAIQuotaState(
    {
      aiQuotaUsed: user.aiQuotaUsed,
      aiQuotaWindowStart: user.aiQuotaWindowStart,
    },
    isPro,
    now
  );

  return {
    userId: user.id,
    email: user.email || "",
    name: user.name,
    role: user.role,
    isFounder,
    isPro,
    plan: isFounder ? "LIFETIME" : user.subscriptionPlan,
    status: isFounder
      ? "LIFETIME"
      : !isPro && user.subscriptionPlan === "FREE"
      ? "FREE"
      : status,
    startedAtIso: user.subscriptionStartedAt
      ? user.subscriptionStartedAt.toISOString()
      : null,
    expiresAtIso: user.subscriptionExpiresAt
      ? user.subscriptionExpiresAt.toISOString()
      : null,
    quota,
  };
}

/**
 * Consumes 1 AI quota unit ONLY AFTER a valid AI response has succeeded.
 * Never deducts for VIP Founder or active Pro subscribers.
 */
export async function consumeFreeAIQuotaOnSuccess(
  userId: string
): Promise<AIQuotaState> {
  const entitlements = await getUserEntitlements(userId);
  if (!entitlements || entitlements.isPro) {
    return computeAIQuotaState({}, true);
  }

  const now = new Date();
  const windowStart = entitlements.quota.windowStartIso
    ? new Date(entitlements.quota.windowStartIso)
    : null;
  const isExpiredOrNew =
    !windowStart || now.getTime() - windowStart.getTime() >= FREE_AI_WINDOW_MS;

  const nextUsed = isExpiredOrNew
    ? 1
    : Math.min(FREE_AI_CHAT_LIMIT, entitlements.quota.used + 1);
  const nextWindowStart = isExpiredOrNew ? now : windowStart;

  await prisma.user.update({
    where: { id: userId },
    data: {
      aiQuotaUsed: nextUsed,
      aiQuotaWindowStart: nextWindowStart,
    },
  });

  return computeAIQuotaState(
    {
      aiQuotaUsed: nextUsed,
      aiQuotaWindowStart: nextWindowStart,
    },
    false,
    now
  );
}

export interface PlatformUpiConfig {
  upiId: string;
  payeeName: string;
  isConfigured: boolean;
}

export async function getPlatformUpiConfig(): Promise<PlatformUpiConfig> {
  const rows = await prisma.platformSetting.findMany({
    where: {
      key: { in: ["upi_id", "upi_payee_name"] },
    },
  });

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const upiId = (
    map.get("upi_id") ||
    process.env.FOUNDER_UPI_ID ||
    ""
  ).trim();
  const payeeName = (
    map.get("upi_payee_name") ||
    process.env.FOUNDER_UPI_PAYEE_NAME ||
    "Aman Vishwakarma"
  ).trim();

  return {
    upiId,
    payeeName,
    isConfigured: Boolean(upiId && upiId.includes("@")),
  };
}
