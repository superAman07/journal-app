import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { getUserEntitlements } from "@/lib/services/subscription-service";
import { getUserTrades } from "@/lib/actions/trade-actions";
import { TradesView } from "@/components/trades/trades-view";

export const metadata: Metadata = {
  title: "Trade Journal — Trading OS",
  description: "Browse, search, filter, edit, and review all logged trades across instruments and markets.",
};

export default async function TradesPage() {
  const [session, trades] = await Promise.all([auth(), getUserTrades()]);
  const entitlements = session?.user?.id
    ? await getUserEntitlements(session.user.id)
    : null;

  return <TradesView initialTrades={trades} isPro={entitlements?.isPro ?? false} />;
}
