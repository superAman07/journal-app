import type { Metadata } from "next";
import { getPricingPageData } from "@/lib/actions/subscription-actions";
import { PricingView } from "@/components/subscription/pricing-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pricing & Pro Upgrade — Trading OS",
  description:
    "Upgrade to TradingOS Pro for unlimited AI Coach conversations, Broker Auto-Sync, multi-format exports, and unlimited compounding goals.",
};

export default async function PricingPage() {
  const data = await getPricingPageData();
  return <PricingView initialData={data} />;
}
