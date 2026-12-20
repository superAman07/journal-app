"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import {
  Settings as SettingsIcon,
  Shield,
  Database,
  Cloud,
  Key,
  Save,
  Check,
  User,
  Wallet,
  Zap,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Trash2,
  RefreshCw,
  ExternalLink,
  Plus,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import { getUserTrades, clearAllUserTrades } from "@/lib/actions/trade-actions";
import { isVipFounder } from "@/lib/auth/permissions";
import { ExportJournalModal } from "@/components/trades/export-journal-modal";
import { ProUpgradeModal } from "@/components/subscription/pro-upgrade-modal";
import { useExchangeRate } from "@/lib/hooks/use-exchange-rate";
import type {
  BrokerConnectionSummary,
  SupportedBroker,
} from "@/lib/services/broker-connection-service";
import {
  BROKER_FIELD_META,
  fetchAndMigrateBrokerConnections,
  getBrokerFieldMeta,
} from "@/components/broker/broker-field-meta";

export default function SettingsPage() {
  const { data: session } = useSession();
  const userId = session?.user?.id || "";
  const [currency, setCurrency] = useState("INR");
  const [startingCapital, setStartingCapital] = useState("100000");
  const [defaultNiftyLot, setDefaultNiftyLot] = useState("65");
  const [traderName, setTraderName] = useState("");
  const [showThoughts, setShowThoughts] = useState(false);
  const [saved, setSaved] = useState(false);

  // Connected Brokers DB State
  const [connections, setConnections] = useState<BrokerConnectionSummary[]>([]);
  const [isLoadingConns, setIsLoadingConns] = useState(true);
  const [brokerNotice, setBrokerNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Setup / Update state per broker
  const [setupBroker, setSetupBroker] = useState<SupportedBroker | null>(null);
  const [angelClientCode, setAngelClientCode] = useState("");
  const [angelPassword, setAngelPassword] = useState("");
  const [angelApiKey, setAngelApiKey] = useState("");
  const [angelTotpSecret, setAngelTotpSecret] = useState("");
  const [dhanClientId, setDhanClientId] = useState("");
  const [dhanAccessToken, setDhanAccessToken] = useState("");

  const [editingField, setEditingField] = useState<{
    broker: SupportedBroker;
    field: string;
    value: string;
  } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<SupportedBroker | null>(null);
  const [busyBroker, setBusyBroker] = useState<SupportedBroker | null>(null);

  // Journal Backup & History Reset State
  const { rate } = useExchangeRate();
  const [journalTrades, setJournalTrades] = useState<any[] | null>(null);
  const [loadingJournalTrades, setLoadingJournalTrades] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [isPro, setIsPro] = useState<boolean>(true);
  const [showProModal, setShowProModal] = useState(false);
  const [confirmClearStep, setConfirmClearStep] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [historyNotice, setHistoryNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadJournalTrades = useCallback(async () => {
    setLoadingJournalTrades(true);
    try {
      const list = await getUserTrades();
      setJournalTrades(list || []);
    } catch {
      setJournalTrades([]);
    } finally {
      setLoadingJournalTrades(false);
    }
  }, []);

  const loadBrokers = useCallback(async () => {
    setIsLoadingConns(true);
    try {
      const list = await fetchAndMigrateBrokerConnections();
      setConnections(list);
    } finally {
      setIsLoadingConns(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const prefCurrency = localStorage.getItem(`pref_currency:${userId}`);
    const prefCapital = localStorage.getItem(`pref_capital:${userId}`);
    const prefLot = localStorage.getItem(`pref_nifty_lot:${userId}`);
    const prefName = localStorage.getItem(`pref_trader_name:${userId}`);

    if (prefCurrency) setCurrency(prefCurrency);
    if (prefCapital) setStartingCapital(prefCapital);
    if (prefLot) setDefaultNiftyLot(prefLot);
    if (prefName) setTraderName(prefName);
    else if (session?.user?.name) setTraderName(session.user.name);
    setShowThoughts(localStorage.getItem(`pref_show_thoughts:${userId}`) === "true");
  }, [userId, session?.user?.name]);

  useEffect(() => {
    loadBrokers();
    loadJournalTrades();
    fetch("/api/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.entitlements && typeof d.entitlements.isPro === "boolean") {
          setIsPro(d.entitlements.isPro);
        }
      })
      .catch(() => {});
  }, [loadBrokers, loadJournalTrades]);

  const handleOpenExport = async () => {
    if (!isPro) {
      setShowProModal(true);
      return;
    }
    if (journalTrades === null) {
      await loadJournalTrades();
    }
    setShowExportModal(true);
  };

  const handleConfirmClearHistory = async () => {
    setClearingHistory(true);
    setHistoryNotice(null);
    try {
      const res = await clearAllUserTrades();
      if (!res?.success) {
        throw new Error("Failed to clear trade history.");
      }
      setJournalTrades([]);
      setConfirmClearStep(false);
      setHistoryNotice({
        type: "success",
        text: "All trade journal history has been permanently cleared.",
      });
    } catch (err: any) {
      setHistoryNotice({
        type: "error",
        text: err?.message || "Could not clear trade history.",
      });
    } finally {
      setClearingHistory(false);
    }
  };

  const handleSave = () => {
    if (!userId) return;
    localStorage.setItem(`pref_currency:${userId}`, currency);
    localStorage.setItem(`pref_capital:${userId}`, startingCapital);
    localStorage.setItem(`pref_nifty_lot:${userId}`, defaultNiftyLot);
    localStorage.setItem(`pref_trader_name:${userId}`, traderName);
    localStorage.setItem(`pref_show_thoughts:${userId}`, String(showThoughts));
    window.dispatchEvent(new CustomEvent("thoughts_pref_changed"));

    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const handleToggleThoughts = () => {
    const next = !showThoughts;
    setShowThoughts(next);
    if (userId) {
      localStorage.setItem(`pref_show_thoughts:${userId}`, String(next));
      window.dispatchEvent(new CustomEvent("thoughts_pref_changed"));
    }
  };

  const handleConnectNewBroker = async (broker: SupportedBroker) => {
    setBusyBroker(broker);
    setBrokerNotice(null);
    try {
      const credentials =
        broker === "ANGEL_ONE"
          ? {
              clientCode: angelClientCode.trim().toUpperCase(),
              password: angelPassword.trim(),
              apiKey: angelApiKey.trim(),
              totpSecret: angelTotpSecret.trim(),
            }
          : {
              clientId: dhanClientId.trim(),
              accessToken: dhanAccessToken.trim(),
            };

      const res = await fetch("/api/broker/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ broker, credentials }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save broker connection.");
      }

      setSetupBroker(null);
      setAngelPassword("");
      setAngelTotpSecret("");
      setDhanAccessToken("");
      setBrokerNotice({
        type: "success",
        text: `${broker === "ANGEL_ONE" ? "Angel One" : "Dhan"} saved securely in database! It will stay connected across all devices until you remove it.`,
      });
      await loadBrokers();
    } catch (err: any) {
      setBrokerNotice({ type: "error", text: err.message || "Could not save broker." });
    } finally {
      setBusyBroker(null);
    }
  };

  const handleUpdateSingleField = async () => {
    if (!editingField || !editingField.value.trim()) {
      setBrokerNotice({ type: "error", text: "Please enter the updated field value." });
      return;
    }

    setBusyBroker(editingField.broker);
    setBrokerNotice(null);
    try {
      const res = await fetch("/api/broker/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          broker: editingField.broker,
          credentials: { [editingField.field]: editingField.value.trim() },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update field.");
      }

      setEditingField(null);
      setBrokerNotice({
        type: "success",
        text: "Updated successfully in database! All other saved fields remained intact.",
      });
      await loadBrokers();
    } catch (err: any) {
      setBrokerNotice({ type: "error", text: err.message || "Update failed." });
    } finally {
      setBusyBroker(null);
    }
  };

  const handleRemoveBroker = async (broker: SupportedBroker) => {
    setBusyBroker(broker);
    setBrokerNotice(null);
    try {
      const res = await fetch(`/api/broker/connections?broker=${broker}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to remove broker.");
      }
      if (broker === "ANGEL_ONE") localStorage.removeItem("trading_os_angel_creds");
      if (broker === "DHAN") localStorage.removeItem("trading_os_dhan_creds");
      setConfirmRemove(null);
      setEditingField(null);
      setBrokerNotice({
        type: "success",
        text: `${broker === "ANGEL_ONE" ? "Angel One" : "Dhan"} removed from your account.`,
      });
      await loadBrokers();
    } catch (err: any) {
      setBrokerNotice({ type: "error", text: err.message || "Could not remove broker." });
    } finally {
      setBusyBroker(null);
    }
  };

  const renderBrokerCard = (broker: SupportedBroker, title: string, desc: string) => {
    const conn = connections.find((c) => c.broker === broker);
    const isBusy = busyBroker === broker;
    const isEditingThis = editingField?.broker === broker;
    const activeFieldKey =
      isEditingThis
        ? editingField.field
        : conn?.status === "NEEDS_UPDATE"
        ? conn.needsUpdateField
        : null;
    const activeFieldMeta = activeFieldKey ? getBrokerFieldMeta(broker, activeFieldKey) : null;
    const allFields = Object.values(BROKER_FIELD_META[broker]);

    return (
      <div key={broker} className="card-elevated p-4 rounded-xl border border-border/50 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                conn
                  ? conn.status === "NEEDS_UPDATE"
                    ? "bg-warn/15 text-warn"
                    : "bg-profit/15 text-profit"
                  : "bg-surface text-muted border border-border-solid"
              }`}
            >
              {conn ? (
                conn.status === "NEEDS_UPDATE" ? (
                  <AlertTriangle className="h-4.5 w-4.5" />
                ) : (
                  <CheckCircle2 className="h-4.5 w-4.5" />
                )
              ) : (
                <Zap className="h-4.5 w-4.5" />
              )}
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-clean flex items-center gap-2 flex-wrap">
                <span>{title}</span>
                {conn ? (
                  <span
                    className={`badge text-[9px] font-bold ${
                      conn.status === "NEEDS_UPDATE" ? "badge-warn" : "badge-profit"
                    }`}
                  >
                    {conn.status === "NEEDS_UPDATE"
                      ? `Needs ${getBrokerFieldMeta(broker, conn.needsUpdateField || "").label}`
                      : `Connected • ${conn.accountLabel || "Saved"}`}
                  </span>
                ) : (
                  <span className="badge text-[9px] bg-surface text-dim border border-border/40">
                    Not Connected
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted mt-0.5">
                {conn
                  ? conn.lastSyncedAt
                    ? `Last synced: ${new Date(conn.lastSyncedAt).toLocaleString()} • Encrypted in DB`
                    : "Saved encrypted in PostgreSQL across all devices until removed."
                  : desc}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {conn ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingThis) {
                      setEditingField(null);
                    } else {
                      setEditingField({
                        broker,
                        field:
                          conn.needsUpdateField ||
                          (broker === "ANGEL_ONE" ? "password" : "accessToken"),
                        value: "",
                      });
                      setConfirmRemove(null);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-surface hover:bg-card border border-border-solid text-[11px] font-semibold text-soft hover:text-clean cursor-pointer transition-colors"
                >
                  {isEditingThis ? "Cancel" : "Update Field"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(confirmRemove === broker ? null : broker)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface hover:bg-loss/15 border border-border-solid hover:border-loss/30 text-[11px] font-semibold text-muted hover:text-loss cursor-pointer transition-colors flex items-center gap-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setSetupBroker(setupBroker === broker ? null : broker)}
                className="btn-primary px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{setupBroker === broker ? "Close" : "Connect Once"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Confirm Removal Drawer */}
        {conn && confirmRemove === broker && (
          <div className="p-3 rounded-lg bg-loss/10 border border-loss/30 flex items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-semibold text-loss">
              Remove {title} from your account? Auto-sync & 1-click fill will pause until re-added.
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-lg bg-surface text-[11px] font-semibold text-soft cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={() => handleRemoveBroker(broker)}
                disabled={isBusy}
                className="px-2.5 py-1 rounded-lg bg-loss text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                {isBusy ? "Removing..." : "Confirm Remove"}
              </button>
            </div>
          </div>
        )}

        {/* Single-Field Update Drawer */}
        {conn && (isEditingThis || (conn.status === "NEEDS_UPDATE" && activeFieldMeta)) && (
          <div className="p-3 rounded-xl bg-surface/80 border border-warn/40 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-clean flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-warn" />
                <span>
                  Update {activeFieldMeta?.label} (other saved details stay intact)
                </span>
              </span>
              {allFields.length > 1 && (
                <div className="flex items-center gap-1 flex-wrap">
                  {allFields.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setEditingField({ broker, field: f.key, value: "" })}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                        activeFieldMeta?.key === f.key
                          ? "bg-warn/20 text-warn border border-warn/40"
                          : "bg-card text-muted hover:text-clean border border-border/40"
                      }`}
                    >
                      {f.key === "clientCode"
                        ? "Client ID"
                        : f.key === "password"
                        ? "PIN/Pass"
                        : f.key === "apiKey"
                        ? "API Key"
                        : f.key === "totpSecret"
                        ? "TOTP"
                        : f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {activeFieldMeta && (
              <>
                <p className="text-[11px] text-muted">{activeFieldMeta.hint}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  {activeFieldMeta.type === "textarea" ? (
                    <textarea
                      value={isEditingThis ? editingField.value : ""}
                      onChange={(e) =>
                        setEditingField({
                          broker,
                          field: activeFieldMeta.key,
                          value: e.target.value,
                        })
                      }
                      placeholder={activeFieldMeta.placeholder}
                      rows={2}
                      className="input-field flex-1 text-xs py-2 font-mono resize-none"
                    />
                  ) : (
                    <input
                      type={activeFieldMeta.type}
                      value={isEditingThis ? editingField.value : ""}
                      onChange={(e) =>
                        setEditingField({
                          broker,
                          field: activeFieldMeta.key,
                          value:
                            activeFieldMeta.key === "clientCode"
                              ? e.target.value.toUpperCase()
                              : e.target.value,
                        })
                      }
                      placeholder={activeFieldMeta.placeholder}
                      className="input-field flex-1 text-xs py-2 font-mono"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isEditingThis) {
                        setEditingField({ broker, field: activeFieldMeta.key, value: "" });
                      } else {
                        handleUpdateSingleField();
                      }
                    }}
                    disabled={isBusy || (isEditingThis && !editingField.value.trim())}
                    className="btn-primary px-4 py-2 rounded-lg text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? "Saving..." : "Save Update"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* First-time Setup Form */}
        {!conn && setupBroker === broker && (
          <div className="p-3.5 rounded-xl bg-surface/70 border border-border/50 space-y-3">
            {broker === "ANGEL_ONE" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="label text-[11px]">Client Code</span>
                  <input
                    value={angelClientCode}
                    onChange={(e) => setAngelClientCode(e.target.value.toUpperCase())}
                    placeholder="e.g. A123456"
                    className="input-field text-xs py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <span className="label text-[11px]">Password or 4-Digit MPIN</span>
                  <input
                    type="password"
                    value={angelPassword}
                    onChange={(e) => setAngelPassword(e.target.value)}
                    placeholder="••••"
                    className="input-field text-xs py-2 font-mono"
                  />
                </div>
                <div>
                  <span className="label text-[11px]">SmartAPI Key</span>
                  <input
                    value={angelApiKey}
                    onChange={(e) => setAngelApiKey(e.target.value)}
                    placeholder="SmartAPI Key"
                    className="input-field text-xs py-2 font-mono"
                  />
                </div>
                <div>
                  <span className="label text-[11px] flex items-center justify-between">
                    <span>TOTP Secret Key</span>
                    <a
                      href="https://smartapi.angelbroking.com"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-accent hover:underline flex items-center gap-0.5"
                    >
                      Portal <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </span>
                  <input
                    type="password"
                    value={angelTotpSecret}
                    onChange={(e) => setAngelTotpSecret(e.target.value)}
                    placeholder="Base32 TOTP Secret"
                    className="input-field text-xs py-2 font-mono"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div>
                  <span className="label text-[11px]">Dhan Client ID</span>
                  <input
                    value={dhanClientId}
                    onChange={(e) => setDhanClientId(e.target.value)}
                    placeholder="e.g. 1100123456"
                    className="input-field text-xs py-2 font-mono"
                  />
                </div>
                <div>
                  <span className="label text-[11px] flex items-center justify-between">
                    <span>Access Token</span>
                    <a
                      href="https://web.dhan.co"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-ai hover:underline flex items-center gap-0.5"
                    >
                      Dhan Portal <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </span>
                  <textarea
                    value={dhanAccessToken}
                    onChange={(e) => setDhanAccessToken(e.target.value)}
                    placeholder="Paste your Dhan Access Token"
                    rows={2}
                    className="input-field text-xs py-2 font-mono resize-none"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSetupBroker(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-muted hover:text-clean cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConnectNewBroker(broker)}
                disabled={isBusy}
                className="btn-primary px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isBusy ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Encrypted to DB</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-clean flex items-center gap-2">
            <SettingsIcon className="h-5 w-5 text-accent" /> Account Settings
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Configure your trading capital, currency preferences, default lot presets, and connected brokers.
          </p>
        </div>
        <button
          onClick={handleSave}
          className="btn-primary text-xs cursor-pointer flex items-center gap-1.5"
        >
          {saved ? <Check className="h-4 w-4 text-profit" /> : <Save className="h-4 w-4" />}
          <span>{saved ? "Saved!" : "Save Preferences"}</span>
        </button>
      </div>

      {saved && (
        <div className="p-3 bg-profit/15 border border-profit/30 text-profit text-xs rounded-xl font-bold flex items-center gap-2">
          <Check className="h-4 w-4" /> Preferences saved successfully to your browser session!
        </div>
      )}

      {/* Trader Profile */}
      <div className="card-top-accent p-5 space-y-4">
        <h2 className="text-sm font-semibold text-clean flex items-center gap-2">
          <User className="h-4 w-4 text-accent" /> Trader Profile
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="label">Trader Display Name</span>
            <input
              type="text"
              value={traderName}
              onChange={(e) => setTraderName(e.target.value)}
              placeholder="Your display name"
              className="input-field font-semibold"
            />
          </div>
          <div>
            <span className="label">Default Options Lot Size</span>
            <input
              type="number"
              value={defaultNiftyLot}
              onChange={(e) => setDefaultNiftyLot(e.target.value)}
              className="input-field font-mono font-bold text-accent"
            />
          </div>
        </div>
      </div>

      {/* Financial Preferences */}
      <div className="card-top-accent card-top-accent-profit p-5 space-y-4">
        <h2 className="text-sm font-semibold text-clean flex items-center gap-2">
          <Wallet className="h-4 w-4 text-accent" /> Portfolio & Currency
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="label">Base Currency</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="input-field font-semibold cursor-pointer"
            >
              <option value="INR">INR (₹) — Indian Rupee</option>
              <option value="USD">USD ($) — US Dollar</option>
              <option value="EUR">EUR (€) — Euro</option>
              <option value="GBP">GBP (£) — British Pound</option>
            </select>
          </div>
          <div>
            <span className="label">Starting Trading Capital</span>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-dim text-xs">
                {currency === "INR" ? "₹" : "$"}
              </span>
              <input
                type="number"
                value={startingCapital}
                onChange={(e) => setStartingCapital(e.target.value)}
                className="input-field font-mono font-bold pl-7"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Optional Personal Focus Thoughts Toggle (OFF by default) */}
      <div className="card-top-accent p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-clean">
            Personal Focus Thoughts on Dashboard
          </h2>
          <p className="text-[11px] text-muted leading-relaxed max-w-xl">
            Off by default. Turn this on only if you want to display your own custom focus taglines or rules on your dashboard. No preset quotes are included — everything stays strictly private to your account.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={showThoughts}
          onClick={handleToggleThoughts}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-accent/40 ${
            showThoughts ? "bg-accent" : "bg-elevated"
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              showThoughts ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>

      {/* Connected Brokers (Persistent Encrypted DB Storage) */}
      <div className="card-top-accent p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-clean flex items-center gap-2">
            <Zap className="h-4 w-4 text-accent" /> Connected Brokers (Saved Once in DB)
          </h2>
          <p className="text-[11px] text-muted mt-0.5">
            Connect once and use across laptop and mobile. Encrypted credentials are never removed until you click Remove.
          </p>
        </div>

        {brokerNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              brokerNotice.type === "success"
                ? "bg-profit/15 border-profit/30 text-profit"
                : "bg-loss/15 border-loss/30 text-loss"
            }`}
          >
            {brokerNotice.type === "success" ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{brokerNotice.text}</span>
          </div>
        )}

        {isLoadingConns ? (
          <div className="py-6 text-center text-xs text-muted flex items-center justify-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin text-accent" />
            <span>Loading saved broker connections...</span>
          </div>
        ) : (
          <div className="space-y-3">
            {renderBrokerCard(
              "ANGEL_ONE",
              "Angel One (SmartAPI)",
              "Auto-generates dynamic TOTP login. Connect once permanently."
            )}
            {renderBrokerCard(
              "DHAN",
              "Dhan (DhanHQ)",
              "Fast API trade sync. Only asks for a fresh token if Dhan expires it."
            )}
          </div>
        )}
      </div>

      {/* Journal Backup & History Management */}
      <div className="card-top-accent card-top-accent-purple p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-clean flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-accent" /> Journal Backup &amp; History Management
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Download your complete trading journal (all execution metrics, mindset notes, mistakes, rules &amp; charts) in Excel, CSV, PDF, or JSON before resetting or archiving history.
            </p>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-surface border border-border-solid text-soft self-start sm:self-auto shrink-0">
            {loadingJournalTrades
              ? "Counting trades..."
              : `${journalTrades?.length ?? 0} trades stored`}
          </span>
        </div>

        {historyNotice && (
          <div
            className={`text-xs px-3 py-2 rounded-xl border flex items-center gap-2 ${
              historyNotice.type === "success"
                ? "bg-profit/10 border-profit/30 text-profit"
                : "bg-loss/10 border-loss/30 text-loss"
            }`}
          >
            {historyNotice.type === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{historyNotice.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleOpenExport}
            disabled={loadingJournalTrades || (journalTrades !== null && journalTrades.length === 0)}
            className="btn-primary text-xs cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Full Journal (Excel / CSV / PDF / JSON)</span>
          </button>

          {!confirmClearStep && (
            <button
              type="button"
              onClick={() => {
                setHistoryNotice(null);
                setConfirmClearStep(true);
              }}
              disabled={loadingJournalTrades || (journalTrades !== null && journalTrades.length === 0)}
              className="btn-secondary text-xs cursor-pointer flex items-center justify-center gap-1.5 text-loss border-loss/30 hover:bg-loss/10 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All Trade History</span>
            </button>
          )}
        </div>

        {confirmClearStep && (
          <div className="p-3.5 rounded-xl bg-loss/10 border border-loss/35 space-y-2.5 animate-in fade-in">
            <div className="flex items-start gap-2 text-xs text-loss">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Permanent Action: Clear Entire Trade History?</div>
                <p className="text-[11px] text-soft leading-relaxed">
                  This deletes all {journalTrades?.length ?? 0} trade records, screenshots, emotions, mistakes, and compliance logs from the database. Strategies and AI Second Brain memories stay intact.{" "}
                  <strong className="text-clean">We strongly recommend clicking Export Full Journal above first.</strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleOpenExport}
                className="btn-secondary text-[11px] cursor-pointer flex items-center gap-1.5"
              >
                <Download className="h-3 w-3 text-accent" />
                <span>Export Backup First</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearStep(false)}
                disabled={clearingHistory}
                className="btn-secondary text-[11px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearHistory}
                disabled={clearingHistory}
                className="px-3 py-1.5 rounded-lg bg-loss text-white text-[11px] font-bold hover:bg-loss/90 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
              >
                {clearingHistory ? (
                  <RefreshCw className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                <span>{clearingHistory ? "Deleting..." : "Yes, Delete All Trades"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Integration Status (VIP Founder / Admin Only) */}
      {isVipFounder(session?.user?.email) && (
        <div className="card-top-accent card-top-accent-purple p-5 space-y-4">
          <h2 className="text-sm font-semibold text-clean flex items-center gap-2">
            <Key className="h-4 w-4 text-accent" /> Integration Status
          </h2>
          <div className="space-y-2">
            <StatusRow icon={<Database className="h-4 w-4 text-muted" />} label="PostgreSQL Database (Prisma)" status="Connected & Active" type="profit" />
            <StatusRow icon={<Shield className="h-4 w-4 text-muted" />} label="Google OAuth Authentication" status="Active Session" type="profit" />
            <StatusRow icon={<Cloud className="h-4 w-4 text-muted" />} label="Chart Screenshot Storage" status="Base64 / Database Ready" type="profit" />
          </div>
        </div>
      )}

      <ExportJournalModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        allTrades={journalTrades || []}
        rate={rate}
      />

      <ProUpgradeModal
        open={showProModal}
        onClose={() => setShowProModal(false)}
        title="Full Multi-Format Export (Pro)"
        description="Exporting complete trade backups to Excel (.xlsx), CSV, PDF, and JSON requires a TradingOS Pro plan."
      />
    </div>
  );
}

function StatusRow({ icon, label, status, type }: { icon: React.ReactNode; label: string; status: string; type: "profit" | "warn" }) {
  return (
    <div className="card-elevated p-3.5 rounded-xl flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        {icon}
        <span className="text-xs font-semibold text-soft">{label}</span>
      </div>
      <span className={`badge ${type === "profit" ? "badge-profit" : "badge-warn"}`}>{status}</span>
    </div>
  );
}
