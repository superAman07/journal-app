"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  getPlatformUpiConfig,
  getUserEntitlements,
  PlatformUpiConfig,
  UserEntitlements,
} from "@/lib/services/subscription-service";
import {
  SUBSCRIPTION_PLANS,
  SubscriptionPlanId,
} from "@/lib/config/subscription-plans";
import { logUserActivity } from "@/lib/services/activity-service";

export interface UserPaymentRequestDTO {
  id: string;
  plan: string;
  amountInr: number;
  utrNumber: string;
  payerUpiId: string | null;
  status: string;
  adminNote: string | null;
  createdAtIso: string;
}

export async function getPricingPageData(): Promise<{
  entitlements: UserEntitlements | null;
  upiConfig: PlatformUpiConfig;
  requests: UserPaymentRequestDTO[];
}> {
  const [session, upiConfig] = await Promise.all([
    auth(),
    getPlatformUpiConfig(),
  ]);

  if (!session?.user?.id) {
    return {
      entitlements: null,
      upiConfig,
      requests: [],
    };
  }

  const [entitlements, requests] = await Promise.all([
    getUserEntitlements(session.user.id),
    prisma.subscriptionPaymentRequest.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  return {
    entitlements,
    upiConfig,
    requests: requests.map((r) => ({
      id: r.id,
      plan: r.plan,
      amountInr: r.amountInr,
      utrNumber: r.utrNumber,
      payerUpiId: r.payerUpiId,
      status: r.status,
      adminNote: r.adminNote,
      createdAtIso: r.createdAt.toISOString(),
    })),
  };
}

export async function submitUtrPaymentProof(input: {
  planId: SubscriptionPlanId;
  utrNumber: string;
  payerUpiId?: string;
  notes?: string;
}): Promise<{
  success: boolean;
  message: string;
  request?: UserPaymentRequestDTO;
}> {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, message: "Please sign in first to submit payment proof." };
  }

  const planMeta = SUBSCRIPTION_PLANS[input.planId];
  if (!planMeta) {
    return { success: false, message: "Invalid subscription plan selected." };
  }

  const cleanUtr = String(input.utrNumber || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();

  if (!/^[A-Z0-9]{8,32}$/.test(cleanUtr)) {
    return {
      success: false,
      message:
        "Please enter a valid 8 to 32 character UPI UTR / Transaction Reference ID (letters and numbers only).",
    };
  }

  const existingDuplicate = await prisma.subscriptionPaymentRequest.findUnique({
    where: { utrNumber: cleanUtr },
  });
  if (existingDuplicate) {
    return {
      success: false,
      message:
        "This UTR / Reference ID has already been submitted. Each UPI payment reference can only be used once.",
    };
  }

  let created;
  try {
    created = await prisma.subscriptionPaymentRequest.create({
      data: {
        userId: session.user.id,
        plan: planMeta.id,
        amountInr: planMeta.priceInr,
        utrNumber: cleanUtr,
        payerUpiId: input.payerUpiId?.trim().slice(0, 80) || null,
        notes: input.notes?.trim().slice(0, 240) || null,
        status: "PENDING",
      },
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return {
        success: false,
        message:
          "This UTR / Reference ID has already been submitted. Each UPI payment reference can only be used once.",
      };
    }
    throw err;
  }

  await logUserActivity(
    session.user.id,
    "UPGRADE_REQUEST",
    `${planMeta.id} (₹${planMeta.priceInr}) · UTR ${cleanUtr}`
  );

  revalidatePath("/pricing");

  return {
    success: true,
    message:
      "Payment reference submitted! We will verify your UTR and unlock Pro on your account.",
    request: {
      id: created.id,
      plan: created.plan,
      amountInr: created.amountInr,
      utrNumber: created.utrNumber,
      payerUpiId: created.payerUpiId,
      status: created.status,
      adminNote: created.adminNote,
      createdAtIso: created.createdAt.toISOString(),
    },
  };
}
