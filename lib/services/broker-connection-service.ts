import { prisma } from "@/lib/prisma";
import { encryptSecretJson, decryptSecretJson } from "@/lib/security/crypto";

export type SupportedBroker = "ANGEL_ONE" | "DHAN";

export interface BrokerConnectionSummary {
  id: string;
  broker: SupportedBroker;
  accountLabel: string | null;
  status: string;
  needsUpdateField: string | null;
  lastError: string | null;
  lastSyncedAt: string | null;
  updatedAt: string;
}

export function isSupportedBroker(value: unknown): value is SupportedBroker {
  return value === "ANGEL_ONE" || value === "DHAN";
}

export function detectBrokerNeedsUpdateField(
  broker: SupportedBroker,
  errorMsg: string
): string | null {
  const lower = (errorMsg || "").toLowerCase();

  if (broker === "DHAN") {
    if (
      lower.includes("client") &&
      (lower.includes("invalid") || lower.includes("not found") || lower.includes("mismatch"))
    ) {
      return "clientId";
    }
    if (
      lower.includes("token") ||
      lower.includes("expired") ||
      lower.includes("unauthorized") ||
      lower.includes("401") ||
      lower.includes("auth") ||
      lower.includes("jwt") ||
      lower.includes("806") ||
      lower.includes("807") ||
      lower.includes("808") ||
      lower.includes("invalid")
    ) {
      return "accessToken";
    }
    return null;
  }

  if (broker === "ANGEL_ONE") {
    if (lower.includes("totp") || lower.includes("otp") || lower.includes("2fa")) {
      return "totpSecret";
    }
    if (
      lower.includes("api key") ||
      lower.includes("apikey") ||
      lower.includes("privatekey") ||
      lower.includes("ab1000")
    ) {
      return "apiKey";
    }
    if (
      lower.includes("client code") ||
      lower.includes("clientcode") ||
      lower.includes("user id") ||
      lower.includes("ab1001")
    ) {
      return "clientCode";
    }
    if (
      lower.includes("password") ||
      lower.includes("mpin") ||
      lower.includes("pin") ||
      lower.includes("ab1004") ||
      lower.includes("ab1007") ||
      lower.includes("invalid") ||
      lower.includes("auth") ||
      lower.includes("login")
    ) {
      return "password";
    }
    return null;
  }

  return null;
}

export async function listUserBrokerConnections(
  userId: string
): Promise<BrokerConnectionSummary[]> {
  const rows = await prisma.brokerConnection.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      broker: true,
      accountLabel: true,
      status: true,
      needsUpdateField: true,
      lastError: true,
      lastSyncedAt: true,
      updatedAt: true,
    },
  });

  return rows
    .filter((r): r is typeof r & { broker: SupportedBroker } => isSupportedBroker(r.broker))
    .map((r) => ({
      id: r.id,
      broker: r.broker,
      accountLabel: r.accountLabel,
      status: r.status,
      needsUpdateField: r.needsUpdateField,
      lastError: r.lastError,
      lastSyncedAt: r.lastSyncedAt ? r.lastSyncedAt.toISOString() : null,
      updatedAt: r.updatedAt.toISOString(),
    }));
}

export async function getDecryptedBrokerCredentials(
  userId: string,
  broker: SupportedBroker
): Promise<Record<string, string> | null> {
  const row = await prisma.brokerConnection.findUnique({
    where: { userId_broker: { userId, broker } },
    select: { encryptedCredentials: true },
  });

  if (!row) return null;
  return decryptSecretJson<Record<string, string>>(row.encryptedCredentials);
}

export async function saveBrokerConnection(
  userId: string,
  broker: SupportedBroker,
  incomingCredentials: Record<string, string | undefined>
): Promise<BrokerConnectionSummary> {
  const existing = await prisma.brokerConnection.findUnique({
    where: { userId_broker: { userId, broker } },
  });

  let existingCreds: Record<string, string> = {};
  if (existing) {
    try {
      existingCreds = decryptSecretJson<Record<string, string>>(existing.encryptedCredentials);
    } catch {
      existingCreds = {};
    }
  }

  // Merge non-empty incoming fields over existing saved credentials so partial single-field updates preserve everything else
  const merged: Record<string, string> = { ...existingCreds };
  for (const [k, v] of Object.entries(incomingCredentials)) {
    if (typeof v === "string" && v.trim() !== "") {
      merged[k] = k === "clientCode" ? v.trim().toUpperCase() : v.trim();
    }
  }

  if (broker === "ANGEL_ONE") {
    const missing: string[] = [];
    if (!merged.clientCode) missing.push("Client Code");
    if (!merged.password) missing.push("Password/PIN");
    if (!merged.apiKey) missing.push("SmartAPI Key");
    if (!merged.totpSecret) missing.push("TOTP Secret");
    if (missing.length > 0) {
      throw new Error(`Missing Angel One field(s): ${missing.join(", ")}`);
    }
  } else if (broker === "DHAN") {
    const missing: string[] = [];
    if (!merged.clientId) missing.push("Dhan Client ID");
    if (!merged.accessToken) missing.push("Access Token");
    if (missing.length > 0) {
      throw new Error(`Missing Dhan field(s): ${missing.join(", ")}`);
    }
  }

  const accountLabel =
    broker === "ANGEL_ONE" ? merged.clientCode : merged.clientId;

  const encryptedCredentials = encryptSecretJson(merged);

  const saved = await prisma.brokerConnection.upsert({
    where: { userId_broker: { userId, broker } },
    update: {
      accountLabel,
      encryptedCredentials,
      status: "CONNECTED",
      needsUpdateField: null,
      lastError: null,
    },
    create: {
      userId,
      broker,
      accountLabel,
      encryptedCredentials,
      status: "CONNECTED",
      needsUpdateField: null,
      lastError: null,
    },
  });

  return {
    id: saved.id,
    broker,
    accountLabel: saved.accountLabel,
    status: saved.status,
    needsUpdateField: saved.needsUpdateField,
    lastError: saved.lastError,
    lastSyncedAt: saved.lastSyncedAt ? saved.lastSyncedAt.toISOString() : null,
    updatedAt: saved.updatedAt.toISOString(),
  };
}

export async function markBrokerNeedsUpdate(
  userId: string,
  broker: SupportedBroker,
  field: string | null,
  errorMessage: string
) {
  await prisma.brokerConnection.updateMany({
    where: { userId, broker },
    data: {
      status: field ? "NEEDS_UPDATE" : "CONNECTED",
      needsUpdateField: field,
      lastError: errorMessage.slice(0, 300),
    },
  });
}

export async function markBrokerSynced(userId: string, broker: SupportedBroker) {
  await prisma.brokerConnection.updateMany({
    where: { userId, broker },
    data: {
      status: "CONNECTED",
      needsUpdateField: null,
      lastError: null,
      lastSyncedAt: new Date(),
    },
  });
}

export async function deleteBrokerConnection(
  userId: string,
  broker: SupportedBroker
): Promise<boolean> {
  const result = await prisma.brokerConnection.deleteMany({
    where: { userId, broker },
  });
  return result.count > 0;
}
