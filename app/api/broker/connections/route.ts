import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  listUserBrokerConnections,
  saveBrokerConnection,
  deleteBrokerConnection,
  isSupportedBroker,
} from "@/lib/services/broker-connection-service";
import { getUserEntitlements } from "@/lib/services/subscription-service";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const connections = await listUserBrokerConnections(session.user.id);
    return NextResponse.json({ success: true, connections });
  } catch (error: any) {
    console.error("[GET /api/broker/connections] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load connected brokers." },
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

    const entitlements = await getUserEntitlements(session.user.id);
    if (!entitlements?.isPro) {
      return NextResponse.json(
        {
          error: "Broker Auto-Sync is a Pro feature. Upgrade to connect Angel One or Dhan.",
          code: "PRO_REQUIRED",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { broker, credentials } = body;

    if (!isSupportedBroker(broker)) {
      return NextResponse.json({ error: "Unsupported broker." }, { status: 400 });
    }

    if (!credentials || typeof credentials !== "object") {
      return NextResponse.json({ error: "Credentials payload is required." }, { status: 400 });
    }

    const connection = await saveBrokerConnection(session.user.id, broker, credentials);
    return NextResponse.json({ success: true, connection });
  } catch (error: any) {
    console.error("[POST /api/broker/connections] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save broker connection." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let broker = searchParams.get("broker");

    if (!broker) {
      try {
        const body = await req.json();
        broker = body?.broker;
      } catch {
        // no json body
      }
    }

    if (!isSupportedBroker(broker)) {
      return NextResponse.json({ error: "Valid broker is required." }, { status: 400 });
    }

    await deleteBrokerConnection(session.user.id, broker);
    return NextResponse.json({ success: true, removed: broker });
  } catch (error: any) {
    console.error("[DELETE /api/broker/connections] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to remove broker connection." },
      { status: 500 }
    );
  }
}
