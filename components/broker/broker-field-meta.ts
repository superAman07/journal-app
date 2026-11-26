import type { BrokerConnectionSummary, SupportedBroker } from "@/lib/services/broker-connection-service";

export interface BrokerFieldMeta {
  key: string;
  label: string;
  placeholder: string;
  type: "text" | "password" | "textarea";
  hint: string;
  portalUrl?: string;
  portalLabel?: string;
}

export const BROKER_DISPLAY_NAMES: Record<SupportedBroker, string> = {
  ANGEL_ONE: "Angel One SmartAPI",
  DHAN: "DhanHQ API",
};

export const BROKER_FIELD_META: Record<SupportedBroker, Record<string, BrokerFieldMeta>> = {
  ANGEL_ONE: {
    clientCode: {
      key: "clientCode",
      label: "Client Code (User ID)",
      placeholder: "e.g. A123456",
      type: "text",
      hint: "Enter your Angel One Client Code. Your other saved credentials stay untouched.",
    },
    password: {
      key: "password",
      label: "Password or 4-Digit MPIN",
      placeholder: "••••",
      type: "password",
      hint: "Angel One requires your current MPIN / password. Your Client Code, API Key & TOTP remain saved.",
    },
    apiKey: {
      key: "apiKey",
      label: "SmartAPI Key",
      placeholder: "e.g. your_smartapi_key",
      type: "text",
      hint: "Enter your updated SmartAPI Key. Your Client Code, PIN & TOTP remain saved.",
      portalUrl: "https://smartapi.angelbroking.com",
      portalLabel: "SmartAPI Portal",
    },
    totpSecret: {
      key: "totpSecret",
      label: "TOTP Secret Key",
      placeholder: "Base32 key from Authenticator",
      type: "password",
      hint: "2FA TOTP verification needs your updated Base32 secret. Other saved details remain intact.",
      portalUrl: "https://smartapi.angelbroking.com",
      portalLabel: "SmartAPI Portal",
    },
  },
  DHAN: {
    clientId: {
      key: "clientId",
      label: "Dhan Client ID",
      placeholder: "e.g. 1100123456",
      type: "text",
      hint: "Enter your updated Dhan Client ID. Your saved token stays intact.",
    },
    accessToken: {
      key: "accessToken",
      label: "Fresh Dhan Access Token",
      placeholder: "Paste your fresh Dhan access token here...",
      type: "textarea",
      hint: "Dhan Access Token expired or needs refresh. Paste only the new token below — your Client ID stays saved.",
      portalUrl: "https://web.dhan.co",
      portalLabel: "Dhan Portal",
    },
  },
};

export function getBrokerFieldMeta(broker: SupportedBroker, fieldKey: string): BrokerFieldMeta {
  const map = BROKER_FIELD_META[broker];
  if (map[fieldKey]) return map[fieldKey];
  const keys = Object.keys(map);
  return map[keys[keys.length - 1]];
}

/**
 * One-time silent migration of legacy browser localStorage broker credentials into encrypted PostgreSQL DB.
 */
export async function fetchAndMigrateBrokerConnections(): Promise<BrokerConnectionSummary[]> {
  try {
    const res = await fetch("/api/broker/connections");
    if (!res.ok) return [];
    const data = await res.json();
    let connections: BrokerConnectionSummary[] = Array.isArray(data.connections) ? data.connections : [];

    // Silently migrate legacy localStorage Angel One creds if not yet in DB
    const hasAngel = connections.some((c) => c.broker === "ANGEL_ONE");
    if (!hasAngel) {
      try {
        const rawAngel = localStorage.getItem("trading_os_angel_creds");
        if (rawAngel) {
          const parsed = JSON.parse(rawAngel);
          if (parsed?.clientCode && parsed?.password && parsed?.apiKey && parsed?.totpSecret) {
            const saveRes = await fetch("/api/broker/connections", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ broker: "ANGEL_ONE", credentials: parsed }),
            });
            if (saveRes.ok) {
              const savedJson = await saveRes.json();
              if (savedJson.connection) connections = [...connections, savedJson.connection];
              localStorage.removeItem("trading_os_angel_creds");
            }
          }
        }
      } catch {
        // ignore invalid legacy entry
      }
    }

    // Silently migrate legacy localStorage Dhan creds if not yet in DB
    const hasDhan = connections.some((c) => c.broker === "DHAN");
    if (!hasDhan) {
      try {
        const rawDhan = localStorage.getItem("trading_os_dhan_creds");
        if (rawDhan) {
          const parsed = JSON.parse(rawDhan);
          if (parsed?.clientId && parsed?.accessToken) {
            const saveRes = await fetch("/api/broker/connections", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ broker: "DHAN", credentials: parsed }),
            });
            if (saveRes.ok) {
              const savedJson = await saveRes.json();
              if (savedJson.connection) connections = [...connections, savedJson.connection];
              localStorage.removeItem("trading_os_dhan_creds");
            }
          }
        }
      } catch {
        // ignore invalid legacy entry
      }
    }

    return connections;
  } catch {
    return [];
  }
}
