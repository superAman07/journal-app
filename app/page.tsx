import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getUserEntitlements } from "@/lib/services/subscription-service";
import { getUserTrades, getDashboardMetrics } from "@/lib/actions/trade-actions";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export const metadata: Metadata = {
  title: "Dashboard — Trading OS",
  description: "Overview of trading performance, recent trades, KPIs, and AI-powered insights.",
};

export default async function HomePage() {
  const [session, trades, metrics] = await Promise.all([
    auth(),
    getUserTrades(),
    getDashboardMetrics(),
  ]);
  const userName = session?.user?.name || null;
  const entitlements = session?.user?.id
    ? await getUserEntitlements(session.user.id)
    : null;

  return (
    <DashboardView
      userName={userName}
      isAuthed={!!session?.user}
      isPro={entitlements?.isPro ?? false}
      initialTrades={trades}
      initialMetrics={metrics}
    />
  );
}
