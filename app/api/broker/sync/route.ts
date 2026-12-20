import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  authenticateAngelOne,
  fetchAngelOneTradebook,
  pairAngelOneTrades,
  AngelOneCredentials,
} from "@/lib/services/angel-one-service";
import {
  fetchDhanTrades,
  pairDhanTrades,
  DhanCredentials,
} from "@/lib/services/dhan-service";
import { parseTradebookCSV } from "@/lib/services/tradebook-csv-service";
import {
  getDecryptedBrokerCredentials,
  saveBrokerConnection,
  markBrokerNeedsUpdate,
  markBrokerSynced,
  detectBrokerNeedsUpdateField,
  isSupportedBroker,
  SupportedBroker,
} from "@/lib/services/broker-connection-service";
import { getUserEntitlements } from "@/lib/services/subscription-service";
import { logUserActivity } from "@/lib/services/activity-service";

export const maxDuration = 30;

async function resolveBrokerCredentials(
  userId: string,
  broker: SupportedBroker,
  incomingCreds?: Record<string, string | undefined>,
  partialCredentials?: Record<string, string | undefined>
): Promise<{ creds: Record<string, string>; fromDb: boolean; hasIncomingUpdates: boolean }> {
  const dbCreds = await getDecryptedBrokerCredentials(userId, broker);
  const merged: Record<string, string> = { ...(dbCreds || {}) };

  let hasIncomingUpdates = false;
  const applyFields = (src?: Record<string, string | undefined>) => {
    if (!src || typeof src !== "object") return;
    for (const [k, v] of Object.entries(src)) {
      if (typeof v === "string" && v.trim() !== "") {
        merged[k] = k === "clientCode" ? v.trim().toUpperCase() : v.trim();
        hasIncomingUpdates = true;
      }
    }
  };

  applyFields(incomingCreds);
  applyFields(partialCredentials);

  return { creds: merged, fromDb: Boolean(dbCreds), hasIncomingUpdates };
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.user.id;
    const body = await req.json();
    const {
      broker,
      credentials,
      partialCredentials,
      csvContent,
      saveConnection = true,
    } = body;

    if (broker === "CSV") {
      if (!csvContent || typeof csvContent !== "string") {
        return NextResponse.json({ error: "CSV file content is required." }, { status: 400 });
      }

      const pairedTrades = parseTradebookCSV(csvContent);
      return NextResponse.json({
        success: true,
        broker: "CSV Tradebook",
        completedTradesCount: pairedTrades.length,
        trades: pairedTrades,
      });
    }

    if (!isSupportedBroker(broker)) {
      return NextResponse.json({ error: "Unsupported broker or method." }, { status: 400 });
    }

    const entitlements = await getUserEntitlements(userId);
    if (!entitlements?.isPro) {
      return NextResponse.json(
        {
          error: "Broker Auto-Sync (Angel One & Dhan) requires a Pro plan.",
          code: "PRO_REQUIRED",
        },
        { status: 403 }
      );
    }

    logUserActivity(userId, "BROKER_SYNC", broker);

    const { creds, fromDb, hasIncomingUpdates } = await resolveBrokerCredentials(
      userId,
      broker,
      credentials,
      partialCredentials
    );

    if (broker === "ANGEL_ONE") {
      if (!creds.clientCode || !creds.password || !creds.apiKey || !creds.totpSecret) {
        return NextResponse.json(
          {
            error: "Angel One requires Client Code, Password/PIN, API Key, and TOTP Secret Key.",
            needsUpdateField: !creds.clientCode
              ? "clientCode"
              : !creds.password
              ? "password"
              : !creds.apiKey
              ? "apiKey"
              : "totpSecret",
          },
          { status: 400 }
        );
      }

      const angelCreds: AngelOneCredentials = {
        clientCode: creds.clientCode,
        password: creds.password,
        apiKey: creds.apiKey,
        totpSecret: creds.totpSecret,
      };

      const authResult = await authenticateAngelOne(angelCreds);
      if (!authResult.success || !authResult.jwtToken) {
        const errText = authResult.error || "Failed to log in to Angel One SmartAPI.";
        const needsUpdateField = detectBrokerNeedsUpdateField("ANGEL_ONE", errText) || "password";
        if (fromDb) {
          await markBrokerNeedsUpdate(userId, "ANGEL_ONE", needsUpdateField, errText);
        }
        return NextResponse.json(
          { error: errText, needsUpdateField, broker: "ANGEL_ONE" },
          { status: 400 }
        );
      }

      const tradebookResult = await fetchAngelOneTradebook(authResult.jwtToken, angelCreds.apiKey);
      if (!tradebookResult.success || !tradebookResult.trades) {
        const errText = tradebookResult.error || "Failed to fetch orders from Angel One.";
        const needsUpdateField = detectBrokerNeedsUpdateField("ANGEL_ONE", errText);
        if (fromDb && needsUpdateField) {
          await markBrokerNeedsUpdate(userId, "ANGEL_ONE", needsUpdateField, errText);
        }
        return NextResponse.json(
          { error: errText, needsUpdateField, broker: "ANGEL_ONE" },
          { status: 400 }
        );
      }

      // Persist or refresh encrypted connection in PostgreSQL when auth succeeds
      let connection = null;
      if (saveConnection || fromDb || hasIncomingUpdates) {
        connection = await saveBrokerConnection(userId, "ANGEL_ONE", angelCreds as unknown as Record<string, string>);
      }
      await markBrokerSynced(userId, "ANGEL_ONE");

      const pairedTrades = pairAngelOneTrades(tradebookResult.trades);
      return NextResponse.json({
        success: true,
        broker: "Angel One",
        totalOrders: tradebookResult.trades.length,
        completedTradesCount: pairedTrades.length,
        trades: pairedTrades,
        connection,
      });
    }

    if (broker === "DHAN") {
      if (!creds.clientId || !creds.accessToken) {
        return NextResponse.json(
          {
            error: "Dhan requires Client ID and Access Token.",
            needsUpdateField: !creds.clientId ? "clientId" : "accessToken",
          },
          { status: 400 }
        );
      }

      const dhanCreds: DhanCredentials = {
        clientId: creds.clientId,
        accessToken: creds.accessToken,
      };

      const dhanResult = await fetchDhanTrades(dhanCreds);
      if (!dhanResult.success || !dhanResult.trades) {
        const errText = dhanResult.error || "Failed to fetch orders from Dhan API.";
        const needsUpdateField = detectBrokerNeedsUpdateField("DHAN", errText) || "accessToken";
        if (fromDb) {
          await markBrokerNeedsUpdate(userId, "DHAN", needsUpdateField, errText);
        }
        return NextResponse.json(
          { error: errText, needsUpdateField, broker: "DHAN" },
          { status: 400 }
        );
      }

      let connection = null;
      if (saveConnection || fromDb || hasIncomingUpdates) {
        connection = await saveBrokerConnection(userId, "DHAN", dhanCreds as unknown as Record<string, string>);
      }
      await markBrokerSynced(userId, "DHAN");

      const pairedTrades = pairDhanTrades(dhanResult.trades);
      return NextResponse.json({
        success: true,
        broker: "Dhan",
        totalOrders: dhanResult.trades.length,
        completedTradesCount: pairedTrades.length,
        trades: pairedTrades,
        connection,
      });
    }

    return NextResponse.json({ error: "Unsupported broker or method." }, { status: 400 });
  } catch (error: any) {
    console.error("[POST /api/broker/sync] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process broker sync request." },
      { status: 500 }
    );
  }
}
