"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { FOUNDER_DISPLAY_NAME, isVipFounder } from "@/lib/auth/permissions";
import {
  isSubscriptionActive,
  SUBSCRIPTION_PLANS,
  SubscriptionPlanId,
} from "@/lib/config/subscription-plans";
import {
  getFounderDeskPath,
  getPlatformUpiConfig,
  PlatformUpiConfig,
} from "@/lib/services/subscription-service";
import { logUserActivity } from "@/lib/services/activity-service";

async function requireFounderSession(): Promise<{
  user: { id: string; email?: string | null; name?: string | null };
}> {
  const session = await auth();
  if (!session?.user?.id || !isVipFounder(session.user.email)) {
    throw new Error("Forbidden: Founder authorization required.");
  }
  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
  };
}

export interface FounderUserRow {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: string;
  subscriptionPlan: string;
  subscriptionStatus: string;
  isCurrentlyPro: boolean;
  isFounder: boolean;
  subscriptionExpiresAtIso: string | null;
  aiQuotaUsed: number;
  lastActiveAtIso: string | null;
  createdAtIso: string;
  tradesCount: number;
  goalsCount: number;
  chatsCount: number;
}

export interface FounderPaymentRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string | null;
  plan: string;
  amountInr: number;
  utrNumber: string;
  payerUpiId: string | null;
  notes: string | null;
  status: string;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAtIso: string | null;
  createdAtIso: string;
}

export interface FounderActivityRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string | null;
  action: string;
  detail: string | null;
  createdAtIso: string;
}

export interface FounderConsoleSnapshot {
  founderName: string;
  founderEmail: string;
  upiConfig: PlatformUpiConfig;
  kpis: {
    totalUsers: number;
    activeProUsers: number;
    freeUsers: number;
    pendingRequests: number;
    totalTradesLogged: number;
    active24hCount: number;
    collectedRevenueInr: number;
  };
  paymentRequests: FounderPaymentRow[];
  users: FounderUserRow[];
  activities: FounderActivityRow[];
}

export async function getFounderConsoleData(): Promise<FounderConsoleSnapshot> {
  const session = await requireFounderSession();
  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [upiConfig, usersRaw, paymentsRaw, activitiesRaw, totalTradesCount] =
    await Promise.all([
      getPlatformUpiConfig(),
      prisma.user.findMany({
        orderBy: [{ createdAt: "desc" }],
        select: {
          id: true,
          name: true,
          email: true,
          image: true,
          role: true,
          subscriptionPlan: true,
          subscriptionStatus: true,
          subscriptionExpiresAt: true,
          aiQuotaUsed: true,
          lastActiveAt: true,
          createdAt: true,
          _count: {
            select: {
              trades: true,
              tradingGoals: true,
              savedAIChats: true,
            },
          },
        },
      }),
      prisma.subscriptionPaymentRequest.findMany({
        orderBy: [{ createdAt: "desc" }],
        take: 100,
        include: {
          user: { select: { email: true, name: true } },
        },
      }),
      prisma.userActivityLog.findMany({
        orderBy: [{ createdAt: "desc" }],
        take: 80,
        include: {
          user: { select: { email: true, name: true } },
        },
      }),
      prisma.trade.count(),
    ]);

  const users: FounderUserRow[] = usersRaw.map((u) => {
    const founder = isVipFounder(u.email);
    const activePro = isSubscriptionActive(
      {
        email: u.email,
        role: u.role,
        subscriptionPlan: u.subscriptionPlan,
        subscriptionStatus: u.subscriptionStatus,
        subscriptionExpiresAt: u.subscriptionExpiresAt,
      },
      founder,
      now
    );

    return {
      id: u.id,
      name: u.name,
      email: u.email || "",
      image: u.image,
      role: founder ? "VIP_ADMIN" : u.role,
      subscriptionPlan: founder ? "LIFETIME" : u.subscriptionPlan,
      subscriptionStatus: founder
        ? "LIFETIME"
        : !activePro && u.subscriptionPlan === "FREE"
        ? "FREE"
        : u.subscriptionStatus,
      isCurrentlyPro: activePro,
      isFounder: founder,
      subscriptionExpiresAtIso: u.subscriptionExpiresAt
        ? u.subscriptionExpiresAt.toISOString()
        : null,
      aiQuotaUsed: u.aiQuotaUsed,
      lastActiveAtIso: u.lastActiveAt ? u.lastActiveAt.toISOString() : null,
      createdAtIso: u.createdAt.toISOString(),
      tradesCount: u._count.trades,
      goalsCount: u._count.tradingGoals,
      chatsCount: u._count.savedAIChats,
    };
  });

  const activeProUsers = users.filter((u) => u.isCurrentlyPro).length;
  const freeUsers = Math.max(0, users.length - activeProUsers);
  const active24hCount = users.filter(
    (u) => u.lastActiveAtIso && new Date(u.lastActiveAtIso) >= since24h
  ).length;
  const pendingRequests = paymentsRaw.filter((p) => p.status === "PENDING").length;
  const collectedRevenueInr = paymentsRaw
    .filter((p) => p.status === "APPROVED")
    .reduce((sum, p) => sum + p.amountInr, 0);

  return {
    founderName: FOUNDER_DISPLAY_NAME,
    founderEmail: session.user.email || "rivalaman123@gmail.com",
    upiConfig,
    kpis: {
      totalUsers: users.length,
      activeProUsers,
      freeUsers,
      pendingRequests,
      totalTradesLogged: totalTradesCount,
      active24hCount,
      collectedRevenueInr,
    },
    paymentRequests: paymentsRaw.map((p) => ({
      id: p.id,
      userId: p.userId,
      userEmail: p.user.email || "",
      userName: p.user.name,
      plan: p.plan,
      amountInr: p.amountInr,
      utrNumber: p.utrNumber,
      payerUpiId: p.payerUpiId,
      notes: p.notes,
      status: p.status,
      adminNote: p.adminNote,
      reviewedBy: p.reviewedBy,
      reviewedAtIso: p.reviewedAt ? p.reviewedAt.toISOString() : null,
      createdAtIso: p.createdAt.toISOString(),
    })),
    users,
    activities: activitiesRaw.map((a) => ({
      id: a.id,
      userId: a.userId,
      userEmail: a.user.email || "",
      userName: a.user.name,
      action: a.action,
      detail: a.detail,
      createdAtIso: a.createdAt.toISOString(),
    })),
  };
}

export async function updateFounderUpiConfig(input: {
  upiId: string;
  payeeName: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const session = await requireFounderSession();
    const cleanUpiId = String(input.upiId || "").trim();
    const cleanPayeeName =
      String(input.payeeName || "").trim() || FOUNDER_DISPLAY_NAME;

    if (!/^[\w.-]{2,64}@[\w.-]{2,32}$/i.test(cleanUpiId)) {
      return {
        success: false,
        message: "Enter a valid UPI ID (example: yourname@okaxis).",
      };
    }

    await prisma.$transaction([
      prisma.platformSetting.upsert({
        where: { key: "upi_id" },
        create: { key: "upi_id", value: cleanUpiId },
        update: { value: cleanUpiId },
      }),
      prisma.platformSetting.upsert({
        where: { key: "upi_payee_name" },
        create: { key: "upi_payee_name", value: cleanPayeeName.slice(0, 80) },
        update: { value: cleanPayeeName.slice(0, 80) },
      }),
    ]);

    const deskPath = getFounderDeskPath(session.user.email);
    if (deskPath) revalidatePath(deskPath);
    revalidatePath("/pricing");

    return { success: true, message: "Personal UPI QR configuration saved." };
  } catch (err: any) {
    return { success: false, message: err?.message || "Failed to update UPI ID." };
  }
}

export async function reviewPaymentRequest(input: {
  requestId: string;
  decision: "APPROVE" | "REJECT";
  adminNote?: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const session = await requireFounderSession();
    const reqRow = await prisma.subscriptionPaymentRequest.findUnique({
      where: { id: input.requestId },
      include: { user: true },
    });

    if (!reqRow) {
      return { success: false, message: "Payment request not found." };
    }
    if (reqRow.status !== "PENDING") {
      return {
        success: false,
        message: `Payment already marked as ${reqRow.status}.`,
      };
    }

    const now = new Date();
    const reviewer = session.user.email || "rivalaman123@gmail.com";

    if (input.decision === "REJECT") {
      await prisma.subscriptionPaymentRequest.update({
        where: { id: reqRow.id },
        data: {
          status: "REJECTED",
          reviewedBy: reviewer,
          reviewedAt: now,
          adminNote: input.adminNote?.trim() || "UTR could not be matched.",
        },
      });
      await logUserActivity(
        reqRow.userId,
        "PLAN_REVOKED",
        `Payment rejected (UTR: ${reqRow.utrNumber})`
      );
      const deskPath = getFounderDeskPath(session.user.email);
      if (deskPath) revalidatePath(deskPath);
      revalidatePath("/pricing");
      return { success: true, message: "Payment request rejected." };
    }

    const planMeta =
      SUBSCRIPTION_PLANS[reqRow.plan as SubscriptionPlanId] ||
      SUBSCRIPTION_PLANS.MONTHLY;

    const currentExpiry = reqRow.user.subscriptionExpiresAt;
    const baseTime =
      reqRow.user.subscriptionStatus === "ACTIVE" &&
      currentExpiry &&
      currentExpiry.getTime() > now.getTime()
        ? currentExpiry
        : now;

    const nextExpiry = new Date(
      baseTime.getTime() + planMeta.durationDays * 24 * 60 * 60 * 1000
    );

    await prisma.$transaction([
      prisma.subscriptionPaymentRequest.update({
        where: { id: reqRow.id },
        data: {
          status: "APPROVED",
          reviewedBy: reviewer,
          reviewedAt: now,
          adminNote: input.adminNote?.trim() || "Verified via UPI history",
        },
      }),
      prisma.user.update({
        where: { id: reqRow.userId },
        data: {
          subscriptionPlan: planMeta.id,
          subscriptionStatus: "ACTIVE",
          subscriptionStartedAt: reqRow.user.subscriptionStartedAt || now,
          subscriptionExpiresAt: nextExpiry,
        },
      }),
    ]);

    await logUserActivity(
      reqRow.userId,
      "PLAN_GRANTED",
      `${planMeta.name} approved (UTR: ${reqRow.utrNumber})`
    );

    const deskPath = getFounderDeskPath(session.user.email);
    if (deskPath) revalidatePath(deskPath);
    revalidatePath("/pricing");
    revalidatePath("/");
    revalidatePath("/ai-coach");
    revalidatePath("/goals");
    revalidatePath("/trades");
    revalidatePath("/settings");

    return {
      success: true,
      message: `${planMeta.name} activated for ${reqRow.user.email} until ${nextExpiry.toLocaleDateString()}.`,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || "Review action failed." };
  }
}

export async function manageUserSubscription(input: {
  targetUserId: string;
  action: "GRANT" | "REVOKE" | "RESET_AI_QUOTA";
  planId?: SubscriptionPlanId | "LIFETIME";
}): Promise<{ success: boolean; message: string }> {
  try {
    const session = await requireFounderSession();
    const target = await prisma.user.findUnique({
      where: { id: input.targetUserId },
    });

    if (!target) {
      return { success: false, message: "Target user not found." };
    }

    if (isVipFounder(target.email) && input.action === "REVOKE") {
      return {
        success: false,
        message: "VIP Founder permanent access cannot be revoked.",
      };
    }

    const now = new Date();
    const deskPath = getFounderDeskPath(session.user.email);

    const revalidateAllUserViews = () => {
      if (deskPath) revalidatePath(deskPath);
      revalidatePath("/pricing");
      revalidatePath("/");
      revalidatePath("/ai-coach");
      revalidatePath("/goals");
      revalidatePath("/trades");
      revalidatePath("/settings");
    };

    if (input.action === "RESET_AI_QUOTA") {
      await prisma.user.update({
        where: { id: target.id },
        data: { aiQuotaUsed: 0, aiQuotaWindowStart: null },
      });
      revalidateAllUserViews();
      return {
        success: true,
        message: `AI 24h cooldown reset for ${target.email}.`,
      };
    }

    if (input.action === "REVOKE") {
      await prisma.user.update({
        where: { id: target.id },
        data: {
          subscriptionPlan: "FREE",
          subscriptionStatus: "FREE",
          subscriptionExpiresAt: null,
        },
      });
      await logUserActivity(target.id, "PLAN_REVOKED", "Revoked by Founder");
      revalidateAllUserViews();
      return { success: true, message: `Pro access revoked for ${target.email}.` };
    }

    const requestedPlan = input.planId || "MONTHLY";
    if (requestedPlan === "LIFETIME") {
      await prisma.user.update({
        where: { id: target.id },
        data: {
          subscriptionPlan: "LIFETIME",
          subscriptionStatus: "LIFETIME",
          subscriptionStartedAt: target.subscriptionStartedAt || now,
          subscriptionExpiresAt: null,
        },
      });
      await logUserActivity(target.id, "PLAN_GRANTED", "Lifetime Pro granted by Founder");
      revalidateAllUserViews();
      return { success: true, message: `Lifetime Pro granted to ${target.email}.` };
    }

    const meta = SUBSCRIPTION_PLANS[requestedPlan];
    const base =
      target.subscriptionStatus === "ACTIVE" &&
      target.subscriptionExpiresAt &&
      target.subscriptionExpiresAt > now
        ? target.subscriptionExpiresAt
        : now;
    const expiresAt = new Date(
      base.getTime() + meta.durationDays * 24 * 60 * 60 * 1000
    );

    await prisma.user.update({
      where: { id: target.id },
      data: {
        subscriptionPlan: meta.id,
        subscriptionStatus: "ACTIVE",
        subscriptionStartedAt: target.subscriptionStartedAt || now,
        subscriptionExpiresAt: expiresAt,
      },
    });
    await logUserActivity(
      target.id,
      "PLAN_GRANTED",
      `${meta.name} granted manually by Founder`
    );

    revalidateAllUserViews();
    return {
      success: true,
      message: `${meta.name} granted to ${target.email}.`,
    };
  } catch (err: any) {
    return { success: false, message: err?.message || "Action failed." };
  }
}
