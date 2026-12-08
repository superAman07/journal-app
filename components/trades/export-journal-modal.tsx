"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  Printer,
  X,
  CheckCircle2,
  Layers,
} from "lucide-react";
import {
  exportJournalToExcel,
  exportJournalToCSV,
  exportJournalToJSON,
  exportJournalToPDF,
} from "@/lib/utils/export-journal";

interface ExportJournalModalProps {
  isOpen: boolean;
  onClose: () => void;
  allTrades: any[];
  filteredTrades?: any[];
  rate?: number;
}

export function ExportJournalModal({
  isOpen,
  onClose,
  allTrades,
  filteredTrades,
  rate = 85,
}: ExportJournalModalProps) {
  const hasFilteredDifference =
    Boolean(filteredTrades) && filteredTrades!.length !== allTrades.length;

  const [scope, setScope] = useState<"all" | "filtered">("all");
  const [includeScreenshots, setIncludeScreenshots] = useState(true);
  const [busyFormat, setBusyFormat] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string>("");

  if (!isOpen || typeof document === "undefined") return null;

  const targetTrades =
    scope === "filtered" && filteredTrades ? filteredTrades : allTrades;
  const scopeLabel =
    scope === "filtered"
      ? `Filtered View (${targetTrades.length} trades)`
      : `Complete History (${allTrades.length} trades)`;

  const handleExport = async (format: "xlsx" | "csv" | "pdf" | "json") => {
    if (targetTrades.length === 0) return;
    setBusyFormat(format);
    setDoneMessage("");
    try {
      const opts = {
        trades: targetTrades,
        rate,
        includeScreenshotsInJson: includeScreenshots,
        includeScreenshotsInPdf: includeScreenshots,
        scopeLabel,
      };
      if (format === "xlsx") await exportJournalToExcel(opts);
      else if (format === "csv") exportJournalToCSV(opts);
      else if (format === "pdf") exportJournalToPDF(opts);
      else if (format === "json") exportJournalToJSON(opts);

      setDoneMessage(
        `Exported ${targetTrades.length} trade${targetTrades.length === 1 ? "" : "s"} with all 49 columns & psychology fields as ${format.toUpperCase()}!`
      );
    } finally {
      setBusyFormat(null);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-100 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-xl bg-card border border-border-solid rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border-solid bg-surface/40">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <Download className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-clean">
                Export Complete Trade Journal
              </h2>
              <p className="text-[11px] text-muted">
                Every execution, option field, 3-phase mindset, rule checklist &amp; KPIs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-elevated text-dim hover:text-clean cursor-pointer transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Scope Selector */}
          {hasFilteredDifference && (
            <div className="flex items-center gap-2 p-1 rounded-xl bg-surface border border-border-solid">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  scope === "all"
                    ? "bg-accent text-white shadow-xs"
                    : "text-muted hover:text-clean"
                }`}
              >
                All History ({allTrades.length})
              </button>
              <button
                type="button"
                onClick={() => setScope("filtered")}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  scope === "filtered"
                    ? "bg-accent text-white shadow-xs"
                    : "text-muted hover:text-clean"
                }`}
              >
                Current Filter ({filteredTrades?.length || 0})
              </button>
            </div>
          )}

          {/* Included Fields Info */}
          <div className="p-3 rounded-xl bg-surface/70 border border-border-solid/60 space-y-1.5 text-[11px] text-soft">
            <div className="font-bold text-clean flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-accent" />
              <span>49 Detailed Columns &amp; Attributes Included:</span>
            </div>
            <p className="text-muted leading-relaxed">
              Dates &amp; Entry/Exit Times · Market, Instrument, Session &amp; Playbook Strategy · Planned/Actual Entry, SL, Target, Exit, Expected &amp; Actual R:R, Slippage · Options Action, CE/PE, Strike, Spot, Lots, Points · Outcome, Exit Reason, Rule Compliance Checklist · Before/During/After Mindset &amp; Emotions, Mistakes &amp; Reflection Notes.
            </p>
          </div>

          {/* Screenshot Inclusion Toggle for PDF & JSON */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface/50 border border-border-solid/50 cursor-pointer">
            <div>
              <span className="text-xs font-semibold text-clean block">
                Include Chart Screenshots (PDF &amp; JSON)
              </span>
              <span className="text-[10px] text-muted">
                Keep checked for a full visual archive before clearing history
              </span>
            </div>
            <input
              type="checkbox"
              checked={includeScreenshots}
              onChange={(e) => setIncludeScreenshots(e.target.checked)}
              className="rounded border-border text-accent focus:ring-0 h-4 w-4 cursor-pointer"
            />
          </label>

          {/* 4 Export Format Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busyFormat !== null || targetTrades.length === 0}
              onClick={() => handleExport("xlsx")}
              className="p-3.5 rounded-xl bg-profit/10 hover:bg-profit/15 border border-profit/30 text-left transition-all cursor-pointer space-y-1 disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-clean flex items-center gap-1.5">
                  <FileSpreadsheet className="h-4 w-4 text-profit" />
                  <span>Excel Workbook (.xlsx)</span>
                </span>
                <span className="badge badge-profit text-[9px]">4 Sheets</span>
              </div>
              <p className="text-[10px] text-muted leading-relaxed">
                Summary KPIs + Full 49-Col Journal + 3-Phase Psychology + Strategy Breakdown.
              </p>
            </button>

            <button
              type="button"
              disabled={busyFormat !== null || targetTrades.length === 0}
              onClick={() => handleExport("pdf")}
              className="p-3.5 rounded-xl bg-accent/10 hover:bg-accent/15 border border-accent/30 text-left transition-all cursor-pointer space-y-1 disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-clean flex items-center gap-1.5">
                  <Printer className="h-4 w-4 text-accent" />
                  <span>Detailed PDF Report</span>
                </span>
                <span className="badge badge-accent text-[9px]">Print / PDF</span>
              </div>
              <p className="text-[10px] text-muted leading-relaxed">
                Clean formatted trade-by-trade dossier with mindset cards &amp; optional charts.
              </p>
            </button>

            <button
              type="button"
              disabled={busyFormat !== null || targetTrades.length === 0}
              onClick={() => handleExport("csv")}
              className="p-3.5 rounded-xl bg-surface hover:bg-elevated border border-border-solid text-left transition-all cursor-pointer space-y-1 disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-clean flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-ai" />
                  <span>Detailed CSV (.csv)</span>
                </span>
                <span className="badge badge-neutral text-[9px]">Universal</span>
              </div>
              <p className="text-[10px] text-muted leading-relaxed">
                All 49 columns with UTF-8 BOM — compatible with Sheets, Python &amp; Excel.
              </p>
            </button>

            <button
              type="button"
              disabled={busyFormat !== null || targetTrades.length === 0}
              onClick={() => handleExport("json")}
              className="p-3.5 rounded-xl bg-surface hover:bg-elevated border border-border-solid text-left transition-all cursor-pointer space-y-1 disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-clean flex items-center gap-1.5">
                  <FileJson className="h-4 w-4 text-warn" />
                  <span>Full JSON Backup (.json)</span>
                </span>
                <span className="badge badge-neutral text-[9px]">Lossless</span>
              </div>
              <p className="text-[10px] text-muted leading-relaxed">
                Complete lossless archive of every database field, tag, and summary.
              </p>
            </button>
          </div>

          {doneMessage && (
            <div className="p-3 rounded-xl bg-profit/15 border border-profit/30 text-profit text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{doneMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 bg-surface/40 border-t border-border-solid flex items-center justify-between text-[11px] text-muted">
          <span>{targetTrades.length} trades ready for export</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-surface hover:bg-elevated border border-border-solid text-soft hover:text-clean font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
