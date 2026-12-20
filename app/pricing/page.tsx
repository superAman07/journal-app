import { getPricingPageData } from "@/lib/actions/subscription-actions";
import { PricingView } from "@/components/subscription/pricing-view";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const data = await getPricingPageData();
  return <PricingView initialData={data} />;
}
