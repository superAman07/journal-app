import type { Metadata } from "next";
import { getUserTradingGoals } from "@/lib/actions/goal-actions";
import { TradingGoalsView } from "@/components/goals/trading-goals-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trading Goals & Compounding Tracker — Trading OS",
  description:
    "Dynamic compounding trade checklists, milestone tracking, and real-vs-planned execution performance.",
};

export default async function TradingGoalsPage() {
  const { goals, linkableTrades } = await getUserTradingGoals();

  return <TradingGoalsView initialGoals={goals} linkableTrades={linkableTrades} />;
}
