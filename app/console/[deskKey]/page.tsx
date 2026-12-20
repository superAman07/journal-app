import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { isVipFounder } from "@/lib/auth/permissions";
import { getFounderDeskKey } from "@/lib/services/subscription-service";
import { getFounderConsoleData } from "@/lib/actions/founder-actions";
import { FounderConsoleView } from "@/components/founder/founder-console-view";

export const dynamic = "force-dynamic";

export default async function FounderDeskPage({
  params,
}: {
  params: Promise<{ deskKey: string }>;
}) {
  const { deskKey } = await params;
  const session = await auth();

  // Strictly require BOTH exact stealth desk key AND founder email identity.
  // Return generic 404 for anyone else so the private route stays undetectable.
  if (
    !session?.user?.id ||
    !isVipFounder(session.user.email) ||
    deskKey !== getFounderDeskKey()
  ) {
    notFound();
  }

  const snapshot = await getFounderConsoleData();

  return <FounderConsoleView initialData={snapshot} />;
}
