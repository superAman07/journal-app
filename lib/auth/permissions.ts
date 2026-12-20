export const VIP_FOUNDER_EMAILS = [
  "rivalaman123@gmail.com",
];

export const FOUNDER_DISPLAY_NAME = "Aman Vishwakarma";

export function isVipFounder(email?: string | null): boolean {
  if (!email) return false;
  return VIP_FOUNDER_EMAILS.includes(email.toLowerCase().trim());
}

export interface UserSubscriptionContext {
  email?: string | null;
  role?: string | null;
  subscriptionStatus?: string | null;
  subscriptionExpiresAt?: Date | string | null;
  isPro?: boolean;
}

export function isProUser(user?: UserSubscriptionContext | null): boolean {
  if (!user) return false;
  if (isVipFounder(user.email) || user.role === "VIP_ADMIN") {
    return true;
  }
  if (typeof user.isPro === "boolean") {
    return user.isPro;
  }
  const status = (user.subscriptionStatus || "").toUpperCase();
  if (status === "LIFETIME") return true;
  if (status !== "ACTIVE") return false;
  if (!user.subscriptionExpiresAt) return false;
  const expires =
    user.subscriptionExpiresAt instanceof Date
      ? user.subscriptionExpiresAt
      : new Date(user.subscriptionExpiresAt);
  return !Number.isNaN(expires.getTime()) && expires.getTime() > Date.now();
}
