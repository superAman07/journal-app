import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  getPricingPageData,
  submitUtrPaymentProof,
} from "@/lib/actions/subscription-actions";
import { SubscriptionPlanId } from "@/lib/config/subscription-plans";

export async function GET() {
  try {
    const data = await getPricingPageData();
    return NextResponse.json({ success: true, ...data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load subscription status" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await req.json();
    const res = await submitUtrPaymentProof({
      planId: body.planId as SubscriptionPlanId,
      utrNumber: body.utrNumber,
      payerUpiId: body.payerUpiId,
      notes: body.notes,
    });
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to submit UTR" },
      { status: 500 }
    );
  }
}
