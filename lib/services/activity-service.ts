import { prisma } from "@/lib/prisma";

export type ActivityAction =
  | "LOGIN"
  | "AI_CHAT"
  | "AI_REPORT"
  | "BROKER_SYNC"
  | "TRADE_CREATE"
  | "EXPORT"
  | "GOAL_CREATE"
  | "UPGRADE_REQUEST"
  | "PLAN_GRANTED"
  | "PLAN_REVOKED";

export async function logUserActivity(
  userId: string | null | undefined,
  action: ActivityAction,
  detail?: string
): Promise<void> {
  if (!userId) return;
  try {
    await prisma.$transaction([
      prisma.userActivityLog.create({
        data: {
          userId,
          action,
          detail: detail ? detail.slice(0, 240) : null,
        },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { lastActiveAt: new Date() },
      }),
    ]);
  } catch (err) {
    console.warn(`[ActivityLog] Failed to record ${action}:`, err);
  }
}
