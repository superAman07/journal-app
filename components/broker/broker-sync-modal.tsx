"use client";

import { useState, useEffect, useRef } from "react";
import {
  Zap,
  Upload,
  CheckCircle2,
  AlertCircle,
  X,
  FileSpreadsheet,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Lock,
  Trash2,
  KeyRound,
  Check,
} from "lucide-react";
import { SyncedTradePreview } from "@/lib/services/angel-one-service";
import { importBrokerTrades } from "@/lib/actions/broker-trade-actions";
import type { BrokerConnectionSummary, SupportedBroker } from "@/lib/services/broker-connection-service";
import {
  BROKER_FIELD_META,
  fetchAndMigrateBrokerConnections,
  getBrokerFieldMeta,
} from "./broker-field-meta";
import Link from "next/link";

interface BrokerSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete?: () => void;
  onConnectionsChange?: (connections: BrokerConnectionSummary[]) => void;
}

export function BrokerSyncModal({
  isOpen,
  onClose,
  onImportComplete,
  onConnectionsChange,
}: BrokerSyncModalProps) {
  const [activeTab, setActiveTab] = useState<"angel" | "dhan" | "csv" | "zerodha">("angel");

  // Saved DB connections
  const [connections, setConnections] = useState<BrokerConnectionSummary[]>([]);
  const [isLoadingConns, setIsLoadingConns] = useState(false);

  // First-time Angel One form state
  const [angelClientCode, setAngelClientCode] = useState("");
  const [angelPassword, setAngelPassword] = useState("");
  const [angelApiKey, setAngelApiKey] = useState("");
  const [angelTotpSecret, setAngelTotpSecret] = useState("");

  // First-time Dhan form state
  const [dhanClientId, setDhanClientId] = useState("");
  const [dhanAccessToken, setDhanAccessToken] = useState("");

  // Single-field update state (when broker asks for an updated token/PIN or user clicks "Update field")
  const [updateFieldKey, setUpdateFieldKey] = useState<string | null>(null);
  const [updateFieldValue, setUpdateFieldValue] = useState("");
  const [confirmRemoveBroker, setConfirmRemoveBroker] = useState<SupportedBroker | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // CSV drag & drop state
  const [csvFileName, setCsvFileName] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync & Preview State
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [previewTrades, setPreviewTrades] = useState<SyncedTradePreview[]>([]);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const loadConnections = async () => {
    setIsLoadingConns(true);
    try {
      const list = await fetchAndMigrateBrokerConnections();
      setConnections(list);
      onConnectionsChange?.(list);
    } finally {
      setIsLoadingConns(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setErrorMessage("");
      setConfirmRemoveBroker(null);
      setUpdateFieldKey(null);
      setUpdateFieldValue("");
      loadConnections();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const angelConn = connections.find((c) => c.broker === "ANGEL_ONE");
  const dhanConn = connections.find((c) => c.broker === "DHAN");

  const activeBrokerEnum: SupportedBroker | null =
    activeTab === "angel" ? "ANGEL_ONE" : activeTab === "dhan" ? "DHAN" : null;
  const activeConn =
    activeTab === "angel" ? angelConn : activeTab === "dhan" ? dhanConn : undefined;

  // Determine which single field (if any) is currently requested from user
  const effectiveUpdateField =
    updateFieldKey || (activeConn?.status === "NEEDS_UPDATE" ? activeConn.needsUpdateField : null);

  const handleSyncBroker = async (broker: SupportedBroker) => {
    const conn = connections.find((c) => c.broker === broker);
    setIsLoading(true);
    setErrorMessage("");
    setPreviewTrades([]);

    try {
      const payload: Record<string, any> = { broker };

      if (conn) {
        // Already saved in DB! Only send partial field if user is updating one.
        if (effectiveUpdateField) {
          if (!updateFieldValue.trim()) {
            const meta = getBrokerFieldMeta(broker, effectiveUpdateField);
            setErrorMessage(`Please enter your updated ${meta.label}.`);
            setIsLoading(false);
            return;
          }
          payload.partialCredentials = { [effectiveUpdateField]: updateFieldValue.trim() };
        }
      } else {
        // First-time connection setup
        if (broker === "ANGEL_ONE") {
          if (!angelClientCode.trim() || !angelPassword.trim() || !angelApiKey.trim() || !angelTotpSecret.trim()) {
            setErrorMessage("Please fill all 4 Angel One SmartAPI fields once to save your connection.");
            setIsLoading(false);
            return;
          }
          payload.credentials = {
            clientCode: angelClientCode.trim().toUpperCase(),
            password: angelPassword.trim(),
            apiKey: angelApiKey.trim(),
            totpSecret: angelTotpSecret.trim(),
          };
        } else {
          if (!dhanClientId.trim() || !dhanAccessToken.trim()) {
            setErrorMessage("Please provide Dhan Client ID and Access Token once to save your connection.");
            setIsLoading(false);
            return;
          }
          payload.credentials = {
            clientId: dhanClientId.trim(),
            accessToken: dhanAccessToken.trim(),
          };
        }
        payload.saveConnection = true;
      }

      const res = await fetch("/api/broker/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(text.slice(0, 120) || "Unable to reach sync service.");
      }

      if (!res.ok || !data.success) {
        if (conn && data.needsUpdateField) {
          setUpdateFieldKey(data.needsUpdateField);
          setUpdateFieldValue("");
          await loadConnections();
        }
        throw new Error(data.error || `Failed to fetch trades from ${broker}.`);
      }

      // Sync succeeded — refresh DB connections, clear temp inputs
      setUpdateFieldKey(null);
      setUpdateFieldValue("");
      setAngelPassword("");
      setAngelTotpSecret("");
      setDhanAccessToken("");
      await loadConnections();

      if (!data.trades || data.trades.length === 0) {
        setErrorMessage(
          `Connected! No completed buy/sell trades found in ${broker === "ANGEL_ONE" ? "Angel One" : "Dhan"} for today.`
        );
      } else {
        setPreviewTrades(data.trades);
      }
    } catch (err: any) {
      console.error(`${broker} Sync Error:`, err);
      setErrorMessage(err.message || `Failed to connect to ${broker}.`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleRemoveConnection = async (broker: SupportedBroker) => {
    setIsRemoving(true);
    setErrorMessage("");
    try {
      const res = await fetch(`/api/broker/connections?broker=${broker}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to remove broker connection.");
      }
      if (broker === "ANGEL_ONE") localStorage.removeItem("trading_os_angel_creds");
      if (broker === "DHAN") localStorage.removeItem("trading_os_dhan_creds");
      setConfirmRemoveBroker(null);
      setUpdateFieldKey(null);
      setUpdateFieldValue("");
      await loadConnections();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to remove broker.");
    } finally {
      setIsRemoving(false);
    }
  };

  // Handle Uploading & Parsing CSV Tradebook
  const handleParseCsv = async (file: File) => {
    setIsLoading(true);
    setErrorMessage("");
    setPreviewTrades([]);
    setCsvFileName(file.name);

    try {
      const text = await file.text();
      const res = await fetch("/api/broker/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          broker: "CSV",
          csvContent: text,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to parse tradebook CSV.");
      }

      if (data.trades.length === 0) {
        setErrorMessage("No matching completed trades found in this CSV file.");
      } else {
        setPreviewTrades(data.trades);
      }
    } catch (err: any) {
      console.error("CSV Parse Error:", err);
      setErrorMessage(err.message || "Failed to parse tradebook file.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleSelectTrade = (id: string) => {
    setPreviewTrades((prev) =>
      prev.map((t) => (t.id === id ? { ...t, selected: !t.selected } : t))
    );
  };

  const handleCommitImport = async () => {
    const selected = previewTrades.filter((t) => t.selected !== false);
    if (selected.length === 0) {
      setErrorMessage("Please select at least 1 trade to import.");
      return;
    }

    setIsImporting(true);
    try {
      const res = await importBrokerTrades(selected);
      if (res.success) {
        setImportStatus(res.message || "Successfully imported trades!");
        if (onImportComplete) onImportComplete();
      } else {
        setErrorMessage(res.error || "Failed to import trades.");
      }
    } catch (e: any) {
      setErrorMessage(e.message || "Error importing trades.");
    } finally {
      setIsImporting(false);
    }
  };

  const totalPnl = previewTrades
    .filter((t) => t.selected !== false)
    .reduce((sum, t) => sum + (t.pnl || 0), 0);

  const selectedCount = previewTrades.filter((t) => t.selected !== false).length;

  const renderConnectedBrokerPanel = (
    broker: SupportedBroker,
    conn: BrokerConnectionSummary,
    accentClass: "accent" | "ai"
  ) => {
    const fieldKey = updateFieldKey || (conn.status === "NEEDS_UPDATE" ? conn.needsUpdateField : null);
    const fieldMeta = fieldKey ? getBrokerFieldMeta(broker, fieldKey) : null;
    const allFields = Object.values(BROKER_FIELD_META[broker]);

    return (
      <div className="space-y-3">
        {/* Saved Account Banner */}
        <div
          className={`p-3.5 rounded-xl border space-y-2 ${
            fieldMeta
              ? "bg-warn/10 border-warn/30"
              : accentClass === "accent"
              ? "bg-profit/10 border-profit/30"
              : "bg-profit/10 border-profit/30"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                  fieldMeta ? "bg-warn/20 text-warn" : "bg-profit/20 text-profit"
                }`}
              >
                {fieldMeta ? <KeyRound className="h-4.5 w-4.5" /> : <CheckCircle2 className="h-4.5 w-4.5" />}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-clean flex items-center gap-2 flex-wrap">
                  <span>
                    {broker === "ANGEL_ONE" ? "Angel One" : "Dhan"} ({conn.accountLabel || "Saved"})
                  </span>
                  <span
                    className={`badge text-[9px] font-bold ${
                      fieldMeta ? "badge-warn" : "badge-profit"
                    }`}
                  >
                    {fieldMeta ? "Update Needed" : "Saved in DB"}
                  </span>
                </div>
                <p className="text-[11px] text-muted mt-0.5">
                  {conn.lastSyncedAt
                    ? `Last synced: ${new Date(conn.lastSyncedAt).toLocaleString()}`
                    : "Encrypted & saved permanently across all your devices."}
                </p>
              </div>
            </div>

            {confirmRemoveBroker !== broker && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (fieldKey) {
                      setUpdateFieldKey(null);
                      setUpdateFieldValue("");
                    } else {
                      setUpdateFieldKey(broker === "ANGEL_ONE" ? "password" : "accessToken");
                      setUpdateFieldValue("");
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-surface hover:bg-elevated border border-border-solid text-[10px] font-semibold text-soft hover:text-clean transition-colors cursor-pointer"
                >
                  {fieldKey && conn.status !== "NEEDS_UPDATE" ? "Cancel Edit" : "Update Field"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemoveBroker(broker)}
                  title="Remove broker from your account"
                  className="px-2 py-1 rounded-lg bg-surface hover:bg-loss/15 border border-border-solid hover:border-loss/30 text-[10px] font-semibold text-muted hover:text-loss transition-colors cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" />
                  <span className="hidden xs:inline">Remove</span>
                </button>
              </div>
            )}
          </div>

          {confirmRemoveBroker === broker && (
            <div className="p-2.5 rounded-lg bg-loss/10 border border-loss/30 flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-semibold text-loss">
                Permanently remove {broker === "ANGEL_ONE" ? "Angel One" : "Dhan"} from your account?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveBroker(null)}
                  disabled={isRemoving}
                  className="px-2.5 py-1 rounded-lg bg-surface text-[10px] font-semibold text-soft hover:text-clean cursor-pointer"
                >
                  Keep
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveConnection(broker)}
                  disabled={isRemoving}
                  className="px-2.5 py-1 rounded-lg bg-loss text-white text-[10px] font-bold hover:opacity-90 cursor-pointer disabled:opacity-50"
                >
                  {isRemoving ? "Removing..." : "Confirm Remove"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Targeted Single-Field Prompt ONLY when broker asks for updated credential or user clicks Update Field */}
        {fieldMeta ? (
          <div className="p-3.5 rounded-xl bg-surface/70 border border-warn/40 space-y-2.5 animate-in fade-in">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-bold text-clean flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-warn" />
                <span>Update {fieldMeta.label}</span>
              </div>
              {allFields.length > 1 && (
                <div className="flex items-center gap-1 flex-wrap">
                  {allFields.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => {
                        setUpdateFieldKey(f.key);
                        setUpdateFieldValue("");
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                        fieldMeta.key === f.key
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

            <p className="text-[11px] text-muted leading-relaxed">{fieldMeta.hint}</p>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-soft">{fieldMeta.label}</label>
                {fieldMeta.portalUrl && (
                  <a
                    href={fieldMeta.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-accent hover:underline flex items-center gap-0.5"
                  >
                    {fieldMeta.portalLabel} <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
              {fieldMeta.type === "textarea" ? (
                <textarea
                  value={updateFieldValue}
                  onChange={(e) => setUpdateFieldValue(e.target.value)}
                  placeholder={fieldMeta.placeholder}
                  rows={2}
                  autoFocus
                  className="input-field text-xs py-2 w-full font-mono resize-none"
                />
              ) : (
                <input
                  type={fieldMeta.type}
                  value={updateFieldValue}
                  onChange={(e) =>
                    setUpdateFieldValue(
                      fieldMeta.key === "clientCode" ? e.target.value.toUpperCase() : e.target.value
                    )
                  }
                  placeholder={fieldMeta.placeholder}
                  autoFocus
                  className="input-field text-xs py-2 w-full font-mono"
                />
              )}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-surface/50 border border-border/30 text-[11px] text-muted flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-profit shrink-0" />
            <span>
              Ready for 1-click sync! Your credentials stay encrypted in PostgreSQL until you explicitly remove them.
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/65 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="card w-full max-w-2xl rounded-2xl border border-border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden bg-card">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-border/40 flex items-center justify-between shrink-0 bg-surface/40">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center font-bold">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-clean flex items-center gap-2">
                1-Click Broker Sync
                <span className="badge badge-accent text-[10px] font-mono">ENCRYPTED DB</span>
              </h3>
              <p className="text-[11px] text-muted">
                Connect once & sync from any device. Only asks for a field if your broker requires an update.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-xl bg-surface hover:bg-elevated text-muted hover:text-clean flex items-center justify-center cursor-pointer transition-all"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Broker Tabs */}
        {previewTrades.length === 0 && !importStatus && (
          <div className="p-3 border-b border-border/30 bg-surface/20 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            <button
              onClick={() => {
                setActiveTab("angel");
                setErrorMessage("");
                setUpdateFieldKey(null);
                setUpdateFieldValue("");
                setConfirmRemoveBroker(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "angel"
                  ? "bg-accent text-white shadow-xs"
                  : "bg-surface text-soft hover:text-clean border border-border-solid"
              }`}
            >
              <span>⚡ Angel One</span>
              {angelConn && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    angelConn.status === "NEEDS_UPDATE" ? "bg-warn" : "bg-profit"
                  }`}
                  title={angelConn.status === "NEEDS_UPDATE" ? "Update needed" : "Connected"}
                />
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("dhan");
                setErrorMessage("");
                setUpdateFieldKey(null);
                setUpdateFieldValue("");
                setConfirmRemoveBroker(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "dhan"
                  ? "bg-ai text-white shadow-xs"
                  : "bg-surface text-soft hover:text-clean border border-border-solid"
              }`}
            >
              <span>⚡ Dhan (DhanHQ)</span>
              {dhanConn && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    dhanConn.status === "NEEDS_UPDATE" ? "bg-warn" : "bg-profit"
                  }`}
                  title={dhanConn.status === "NEEDS_UPDATE" ? "Update needed" : "Connected"}
                />
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("csv");
                setErrorMessage("");
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "csv"
                  ? "bg-profit text-white shadow-xs"
                  : "bg-surface text-soft hover:text-clean border border-border-solid"
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Universal CSV / Excel</span>
            </button>

            <button
              onClick={() => {
                setActiveTab("zerodha");
                setErrorMessage("");
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "zerodha"
                  ? "bg-card-accent text-clean border border-border"
                  : "bg-surface text-dim hover:text-soft border border-border-solid"
              }`}
            >
              <span>⏳ Zerodha Kite</span>
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-loss/15 border border-loss/30 text-loss text-xs flex items-start gap-2.5 animate-in fade-in">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Import Success State */}
          {importStatus ? (
            <div className="text-center py-10 space-y-4 animate-in fade-in">
              <div className="h-14 w-14 rounded-2xl bg-profit/15 text-profit mx-auto flex items-center justify-center border border-profit/30 shadow-lg">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-clean">Trades Successfully Journaled!</h4>
                <p className="text-xs text-muted max-w-sm mx-auto">{importStatus}</p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <Link
                  href="/trades"
                  onClick={onClose}
                  className="btn-primary px-4 py-2 text-xs rounded-xl cursor-pointer"
                >
                  View in Trade Journal
                </Link>
                <Link
                  href="/ai-coach"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-ai/15 hover:bg-ai/25 text-ai border border-ai/30 transition-all cursor-pointer"
                >
                  Audit with AI Coach →
                </Link>
              </div>
            </div>
          ) : previewTrades.length > 0 ? (
            /* Trades Preview List */
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-border/30">
                <div>
                  <h4 className="text-xs font-bold text-clean flex items-center gap-2">
                    Review Executed Trades ({selectedCount}/{previewTrades.length} selected)
                  </h4>
                  <p className="text-[10px] text-muted">
                    Uncheck any trades you don&apos;t want to record in your journal
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-muted font-mono block">Estimated Net P&L</span>
                  <span
                    className={`font-mono font-bold text-xs sm:text-sm ${
                      totalPnl >= 0 ? "text-profit" : "text-loss"
                    }`}
                  >
                    {totalPnl >= 0 ? `+₹${totalPnl.toFixed(2)}` : `-₹${Math.abs(totalPnl).toFixed(2)}`}
                  </span>
                </div>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {previewTrades.map((trade) => (
                  <div
                    key={trade.id}
                    onClick={() => handleToggleSelectTrade(trade.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      trade.selected !== false
                        ? "bg-surface/80 border-accent/40 shadow-xs"
                        : "bg-surface/30 border-border/40 opacity-50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={trade.selected !== false}
                        onChange={() => handleToggleSelectTrade(trade.id)}
                        className="rounded border-border text-accent focus:ring-0 cursor-pointer h-4 w-4"
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="truncate">
                        <div className="font-bold text-xs text-clean flex items-center gap-2 truncate">
                          <span className="truncate">{trade.instrument}</span>
                          <span
                            className={`badge text-[9px] font-bold ${
                              trade.outcome === "WIN"
                                ? "badge-profit"
                                : trade.outcome === "LOSS"
                                ? "badge-loss"
                                : "badge-neutral"
                            }`}
                          >
                            {trade.outcome}
                          </span>
                        </div>
                        <div className="text-[10px] text-muted font-mono flex items-center gap-2 pt-0.5">
                          <span>Qty: {trade.positionSize}</span>
                          <span>•</span>
                          <span>Entry: ₹{trade.actualEntry}</span>
                          <span>•</span>
                          <span>Exit: ₹{trade.actualExit}</span>
                          <span>•</span>
                          <span className="text-dim">{trade.entryTime}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`font-mono font-bold text-xs block ${
                          trade.pnl >= 0 ? "text-profit" : "text-loss"
                        }`}
                      >
                        {trade.pnl >= 0 ? `+₹${trade.pnl}` : `-₹${Math.abs(trade.pnl)}`}
                      </span>
                      <span className="text-[10px] text-muted font-mono">
                        {trade.optionPoints >= 0 ? `+${trade.optionPoints} pts` : `${trade.optionPoints} pts`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : isLoadingConns && (activeTab === "angel" || activeTab === "dhan") ? (
            <div className="py-8 text-center text-xs text-muted flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-accent" />
              <span>Checking saved broker connections...</span>
            </div>
          ) : (
            <>
              {activeTab === "angel" &&
                (angelConn ? (
                  renderConnectedBrokerPanel("ANGEL_ONE", angelConn, "accent")
                ) : (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-accent/10 border border-accent/20 text-xs text-soft space-y-1">
                      <div className="font-bold text-clean flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 text-accent" />
                        <span>Connect Angel One SmartAPI Once</span>
                      </div>
                      <p className="text-[11px] text-muted leading-relaxed">
                        Enter your details once. We encrypt and store them in your PostgreSQL account across all devices until you explicitly remove Angel One.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1">
                          Client Code (User ID)
                        </label>
                        <input
                          value={angelClientCode}
                          onChange={(e) => setAngelClientCode(e.target.value.toUpperCase())}
                          placeholder="e.g. A123456"
                          className="input-field text-xs py-2 w-full font-mono uppercase"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1">
                          Password or 4-Digit PIN
                        </label>
                        <input
                          type="password"
                          value={angelPassword}
                          onChange={(e) => setAngelPassword(e.target.value)}
                          placeholder="••••"
                          className="input-field text-xs py-2 w-full font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1">
                          SmartAPI Key
                        </label>
                        <input
                          value={angelApiKey}
                          onChange={(e) => setAngelApiKey(e.target.value)}
                          placeholder="e.g. your_smartapi_key"
                          className="input-field text-xs py-2 w-full font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1 flex items-center justify-between">
                          <span>TOTP Secret Key</span>
                          <a
                            href="https://smartapi.angelbroking.com"
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] text-accent hover:underline flex items-center gap-0.5"
                          >
                            SmartAPI Portal <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </label>
                        <input
                          type="password"
                          value={angelTotpSecret}
                          onChange={(e) => setAngelTotpSecret(e.target.value)}
                          placeholder="Base32 key from Authenticator"
                          className="input-field text-xs py-2 w-full font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}

              {activeTab === "dhan" &&
                (dhanConn ? (
                  renderConnectedBrokerPanel("DHAN", dhanConn, "ai")
                ) : (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-ai/10 border border-ai/20 text-xs text-soft space-y-1">
                      <div className="font-bold text-clean flex items-center gap-1.5">
                        <Zap className="h-4 w-4 text-ai" />
                        <span>Connect DhanHQ API Once</span>
                      </div>
                      <p className="text-[11px] text-muted leading-relaxed">
                        Save your Dhan Client ID and Access Token encrypted in your account once. If Dhan ever expires your token, we&apos;ll ask ONLY for the fresh token while keeping your Client ID saved.
                      </p>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1">
                          Dhan Client ID
                        </label>
                        <input
                          value={dhanClientId}
                          onChange={(e) => setDhanClientId(e.target.value)}
                          placeholder="e.g. 1100123456"
                          className="input-field text-xs py-2 w-full font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-soft mb-1 flex items-center justify-between">
                          <span>Access Token</span>
                          <a
                            href="https://web.dhan.co"
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] text-ai hover:underline flex items-center gap-0.5"
                          >
                            Dhan Portal <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </label>
                        <textarea
                          value={dhanAccessToken}
                          onChange={(e) => setDhanAccessToken(e.target.value)}
                          placeholder="Paste your Dhan access token here..."
                          rows={2}
                          className="input-field text-xs py-2 w-full font-mono resize-none"
                        />
                      </div>
                    </div>
                  </div>
                ))}

              {activeTab === "csv" && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-profit/10 border border-profit/20 text-xs text-soft space-y-1">
                    <div className="font-bold text-clean flex items-center gap-1.5">
                      <FileSpreadsheet className="h-4 w-4 text-profit" />
                      <span>Universal 1-Click CSV/Excel Tradebook</span>
                    </div>
                    <p className="text-[11px] text-muted leading-relaxed">
                      Works for Angel One, Zerodha Console, Dhan, Groww, and Upstox tradebook exports. Zero API setup required!
                    </p>
                  </div>

                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="p-6 sm:p-8 rounded-2xl border-2 border-dashed border-border/60 hover:border-profit/60 bg-surface/40 hover:bg-surface/80 transition-all cursor-pointer text-center space-y-2 group"
                  >
                    <div className="h-12 w-12 rounded-xl bg-surface mx-auto flex items-center justify-center text-muted group-hover:text-profit border border-border/40 transition-colors">
                      <Upload className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-clean">
                        {csvFileName ? `Selected: ${csvFileName}` : "Drop your Tradebook CSV here, or click to browse"}
                      </p>
                      <p className="text-[10px] text-muted">Supports .csv exports from any broker</p>
                    </div>
                  </div>

                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleParseCsv(file);
                    }}
                  />
                </div>
              )}

              {activeTab === "zerodha" && (
                <div className="space-y-4 py-2">
                  <div className="p-4 rounded-xl bg-card-accent border border-border/60 space-y-2 text-center">
                    <div className="h-10 w-10 rounded-xl bg-surface mx-auto flex items-center justify-center text-muted border border-border/40">
                      <Lock className="h-5 w-5 text-dim" />
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-clean">Zerodha Kite Direct API — Coming Soon</h4>
                    <p className="text-[11px] text-muted max-w-md mx-auto leading-relaxed">
                      Zerodha requires a ₹2,000/month retail Kite API developer fee and manual daily token approvals. Direct sync is coming in the next release.
                    </p>
                    <div className="pt-2">
                      <button
                        onClick={() => setActiveTab("csv")}
                        className="btn-primary px-4 py-2 text-xs rounded-xl cursor-pointer"
                      >
                        Use Free Zerodha CSV Importer Instead →
                      </button>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface/50 border border-border/30 text-[11px] text-muted space-y-1">
                    <p className="font-semibold text-clean">How to download from Zerodha (30 seconds):</p>
                    <p>1. Open Zerodha Console → Reports → Tradebook.</p>
                    <p>2. Select Today&apos;s date (or any date range) → Click Download CSV.</p>
                    <p>3. Drop the file in our Universal CSV tab to import all trades instantly!</p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 sm:p-4 bg-surface/40 border-t border-border/30 flex items-center justify-between shrink-0">
          {previewTrades.length > 0 && !importStatus ? (
            <>
              <button
                onClick={() => setPreviewTrades([])}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-clean cursor-pointer transition-all"
              >
                ← Back
              </button>
              <button
                onClick={handleCommitImport}
                disabled={isImporting || selectedCount === 0}
                className="btn-primary px-4 py-2 rounded-xl text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isImporting ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Import {selectedCount} Trades into Journal</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-clean cursor-pointer transition-all"
              >
                Close
              </button>
              {activeBrokerEnum && !importStatus && !isLoadingConns && (
                <button
                  onClick={() => handleSyncBroker(activeBrokerEnum)}
                  disabled={isLoading}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all shadow-xs ${
                    activeTab === "dhan" ? "bg-ai hover:opacity-90" : "btn-primary"
                  }`}
                >
                  {isLoading ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>{activeConn ? "Syncing..." : "Connecting & Saving..."}</span>
                    </>
                  ) : (
                    <>
                      <Zap className="h-4 w-4" />
                      <span>
                        {activeConn && effectiveUpdateField
                          ? `Update & Sync ${activeTab === "angel" ? "Angel One" : "Dhan"}`
                          : activeConn
                          ? `Sync ${activeTab === "angel" ? "Angel One" : "Dhan"} Today`
                          : `Connect & Sync ${activeTab === "angel" ? "Angel One" : "Dhan"}`}
                      </span>
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
