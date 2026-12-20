import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getUserEntitlements } from "@/lib/services/subscription-service";
import { getUserTradingGoals } from "@/lib/actions/goal-actions";
import { TradingGoalsView } from "@/components/goals/trading-goals-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trading Goals & Compounding Tracker — Trading OS",
  description:
    "Dynamic compounding trade checklists, milestone tracking, and real-vs-planned execution performance.",
};

export default async function TradingGoalsPage() {
  const [session, goalsData] = await Promise.all([auth(), getUserTradingGoals()]);
  const entitlements = session?.user?.id
    ? await getUserEntitlements(session.user.id)
    : null;

  return (
    <TradingGoalsView
      initialGoals={goalsData.goals}
      linkableTrades={goalsData.linkableTrades}
      isPro={entitlements?.isPro ?? false}
    />
  );
}
