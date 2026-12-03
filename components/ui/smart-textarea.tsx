"use client";

import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  ListOrdered,
  List,
  FileText,
  Check,
  RotateCcw,
  Bold,
  Italic,
  Heading,
  Code,
  Highlighter,
  Quote,
  Minus,
  Eye,
  Pencil,
  Undo2,
} from "lucide-react";
import { RichTextViewer } from "./rich-text-viewer";

interface SmartTextareaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minRows?: number;
  maxRows?: number;
  className?: string;
  label?: string;
  templateMode?: "strategy" | "reflection";
}

const TRADING_TERMS: Record<string, string> = {
  sl: "SL",
  tp: "TP",
  rr: "R:R",
  pnl: "P&L",
  vwap: "VWAP",
  ema: "EMA",
  sma: "SMA",
  rsi: "RSI",
  fomo: "FOMO",
  ob: "OB",
  fvg: "FVG",
  htf: "HTF",
  ltf: "LTF",
  pdc: "PDC",
  pdh: "PDH",
  pdl: "PDL",
  cpr: "CPR",
  bos: "BOS",
  choch: "CHoCH",
  ce: "CE",
  pe: "PE",
  atm: "ATM",
  otm: "OTM",
  itm: "ITM",
  oi: "OI",
  ltp: "LTP",
  ath: "ATH",
  atl: "ATL",
  nifty: "Nifty",
  banknifty: "BankNifty",
  finnifty: "FinNifty",
  midcpnifty: "MidcapNifty",
  sensex: "Sensex",
  crude: "Crude",
  gold: "Gold",
  silver: "Silver",
  btc: "BTC",
  eth: "ETH",
  usdt: "USDT",
  inr: "INR",
};

const CALLOUT_PREFIXES = [
  "rule",
  "golden rule",
  "warning",
  "caution",
  "note",
  "important",
  "remember",
  "never",
  "always",
];

function normalizeTradingVocabulary(input: string): string {
  let out = input;
  Object.entries(TRADING_TERMS).forEach(([term, replacement]) => {
    const regex = new RegExp(`\\b${term}\\b`, "gi");
    out = out.replace(regex, replacement);
  });
  // Normalize S&R / s&r -> S&R
  out = out.replace(/\bs\s*&\s*r\b/gi, "S&R");
  // Normalize R:R variations like r:r or R/R
  out = out.replace(/\br\s*[:/]\s*r\b/gi, "R:R");
  return out;
}

function highlightTimesAndKeyTags(line: string): string {
  // Split by existing inline code segments so we never double-wrap backticks
  const segments = line.split(/(`[^`]+`)/g);
  return segments
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // already inside `...`
      // Format times like 9:15 am, 2:50pm, 3 PM -> `9:15 AM`
      let s = seg.replace(
        /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/gi,
        (_m, h, mins, ampm) =>
          `\`${h}${mins ? `:${mins}` : ""} ${ampm.toUpperCase()}\``
      );
      // Highlight key option leg badges (CE) / (PE) -> (`CE`) / (`PE`) if not already tagged
      s = s.replace(/\((CE|PE)\)/g, "(`$1`)");
      return s;
    })
    .join("");
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(And|Or|Of|In|On|At|To|For|With|The|A|An)\b/g, (w, _g, offset) =>
      offset === 0 ? w : w.toLowerCase()
    );
}

/**
 * Advanced Smart Auto-Format:
 * - Preserves existing Markdown headings, quotes, dividers, and bolding
 * - Upgrades section titles to ### Headings
 * - Automatically bolds leading sub-headings before ":" in numbered/bulleted steps (e.g. `1. **Morning Time Window:** ...`)
 * - Wraps critical warnings/rules as callout blockquotes (`> **Rule:** ...`)
 * - Standardizes trading vocabulary (SL, TP, VWAP, EMA, OB, FVG, CE, PE, Nifty, etc.)
 * - Highlights market time windows (`9:15 AM`, `2:50 PM`) cleanly
 */
export function smartAutoFormatText(rawInput: string): string {
  if (!rawInput.trim()) return rawInput;

  // Clean general inline spacing without touching newlines
  let normalized = rawInput
    .replace(/[ \t]+/g, " ")
    .replace(/ ,/g, ",")
    .replace(/ \./g, ".")
    .replace(/ ;/g, ";")
    .replace(/ :/g, ":")
    .replace(/,([^\s0-9])/g, ", $1");

  const rawLines = normalized.split(/\r?\n/).map((l) => l.trim());

  // If user pasted a single long paragraph without line breaks, split sentences cleanly
  let lines: string[];
  const nonEmpty = rawLines.filter(Boolean);
  if (nonEmpty.length === 1 && nonEmpty[0].length > 75 && !nonEmpty[0].startsWith("#")) {
    lines = nonEmpty[0]
      .split(/(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    lines = rawLines;
  }

  let numberedCounter = 1;
  const result: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Preserve deliberate blank lines (avoid double blank lines)
    if (!line) {
      if (result.length > 0 && result[result.length - 1] !== "") {
        result.push("");
      }
      continue;
    }

    // Preserve horizontal dividers
    if (/^([-*_]){3,}$/.test(line)) {
      result.push("---");
      numberedCounter = 1;
      continue;
    }

    // Preserve & clean existing Markdown headings (#, ##, ###)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const hashes = headingMatch[1];
      let title = headingMatch[2].replace(/:$/, "").trim();
      title = normalizeTradingVocabulary(title);
      title = title.charAt(0).toUpperCase() + title.slice(1);
      result.push(`${hashes} ${title}`);
      numberedCounter = 1;
      continue;
    }

    // Detect standalone section headers:
    // e.g. "ENTRY RULES:", "[Confluence]", "PHASE 1 - SETUP", or short ALL CAPS heading
    const bracketHeader = line.match(/^\[([^\]]+)\]$/);
    const trailingColonOnly = /^([A-Za-z0-9 &/+()-]{2,45}):$/.test(line);
    const allCapsHeader =
      line.length >= 4 &&
      line.length <= 45 &&
      line === line.toUpperCase() &&
      /[A-Z]/.test(line) &&
      !/^\d/.test(line);

    if (bracketHeader || trailingColonOnly || allCapsHeader) {
      let headerText = bracketHeader
        ? bracketHeader[1]
        : line.replace(/:$/, "").trim();
      if (allCapsHeader) {
        headerText = toTitleCase(headerText);
      }
      headerText = normalizeTradingVocabulary(headerText);
      headerText = headerText.charAt(0).toUpperCase() + headerText.slice(1);
      if (result.length > 0 && result[result.length - 1] !== "") {
        result.push("");
      }
      result.push(`### ${headerText}`);
      numberedCounter = 1;
      continue;
    }

    // Preserve blockquotes (> ...) and bold callout label if present
    if (line.startsWith("> ")) {
      let body = normalizeTradingVocabulary(line.slice(2).trim());
      body = formatLeadingLabelBold(body);
      body = highlightTimesAndKeyTags(ensureEndPunctuation(body));
      result.push(`> ${body}`);
      continue;
    }

    // Detect explicit bullet points (-, *, •)
    const bulletMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      let body = normalizeTradingVocabulary(bulletMatch[1].trim());
      body = formatLeadingLabelBold(body);
      body = highlightTimesAndKeyTags(ensureEndPunctuation(body));
      result.push(`• ${body}`);
      continue;
    }

    // Detect numbered points (1. ..., 1) ...)
    const numMatch = line.match(/^(\d+)[\.\)]\s+(.+)$/);
    if (numMatch) {
      let body = normalizeTradingVocabulary(numMatch[2].trim());
      body = formatLeadingLabelBold(body);
      body = highlightTimesAndKeyTags(ensureEndPunctuation(body));
      result.push(`${numberedCounter}. ${body}`);
      numberedCounter++;
      continue;
    }

    // Detect callout lines starting with Rule:, Warning:, Important:, Note:, Never:, Always:
    const colonSplit = line.match(/^([^:]{2,42}):\s+(.+)$/);
    if (colonSplit) {
      const labelClean = colonSplit[1].replace(/\*\*/g, "").trim();
      const lowerLabel = labelClean.toLowerCase();
      if (CALLOUT_PREFIXES.includes(lowerLabel)) {
        const rest = highlightTimesAndKeyTags(
          ensureEndPunctuation(normalizeTradingVocabulary(capitalizeFirst(colonSplit[2].trim())))
        );
        result.push(`> **${normalizeTradingVocabulary(capitalizeFirst(labelClean))}:** ${rest}`);
        continue;
      }

      // Otherwise treat `Label: Description` as a clean numbered step with bold title!
      const boldLabel = `**${normalizeTradingVocabulary(capitalizeFirst(labelClean))}:**`;
      const rest = highlightTimesAndKeyTags(
        ensureEndPunctuation(normalizeTradingVocabulary(capitalizeFirst(colonSplit[2].trim())))
      );
      result.push(`${numberedCounter}. ${boldLabel} ${rest}`);
      numberedCounter++;
      continue;
    }

    // Plain sentence line: capitalize, normalize terms, highlight times, add punctuation
    let clean = normalizeTradingVocabulary(capitalizeFirst(line));
    clean = highlightTimesAndKeyTags(ensureEndPunctuation(clean));
    // If inside an active numbered sequence or multi-line rule list, keep clean flow
    if (nonEmpty.length >= 2 && nonEmpty.length === 1) {
      result.push(`${numberedCounter}. ${clean}`);
      numberedCounter++;
    } else {
      result.push(clean);
    }
  }

  return result.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ensureEndPunctuation(s: string): string {
  if (!s) return s;
  return /[.?!:;)`*]$/.test(s) ? s : `${s}.`;
}

function formatLeadingLabelBold(body: string): string {
  // Already starts with **...**
  if (/^\*\*[^*]+\*\*/.test(body)) {
    return body;
  }
  const colonMatch = body.match(/^([^:]{2,48}):\s+(.+)$/);
  if (colonMatch) {
    const label = capitalizeFirst(colonMatch[1].trim());
    const rest = capitalizeFirst(colonMatch[2].trim());
    return `**${label}:** ${rest}`;
  }
  return capitalizeFirst(body);
}

export function SmartTextarea({
  value,
  onChange,
  placeholder = "Write your reflections, execution notes, or psychology...",
  minRows = 4,
  className = "",
  label,
  templateMode = "reflection",
}: SmartTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [formattedNotice, setFormattedNotice] = useState(false);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [previousValue, setPreviousValue] = useState<string | null>(null);

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const newHeight = Math.max(el.scrollHeight, minRows * 24);
    el.style.height = `${newHeight}px`;
  };

  useEffect(() => {
    if (mode === "edit") {
      adjustHeight();
    }
  }, [value, mode]);

  const wrapSelection = (
    prefix: string,
    suffix: string,
    placeholderText: string
  ) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${prefix}${placeholderText}${suffix}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);

    // Toggle off if already wrapped identically
    if (
      selected &&
      value.slice(Math.max(0, start - prefix.length), start) === prefix &&
      value.slice(end, end + suffix.length) === suffix
    ) {
      const unwrapped =
        value.slice(0, start - prefix.length) +
        selected +
        value.slice(end + suffix.length);
      onChange(unwrapped);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start - prefix.length, end - prefix.length);
      });
      return;
    }

    const inner = selected || placeholderText;
    const updated = value.slice(0, start) + prefix + inner + suffix + value.slice(end);
    onChange(updated);

    requestAnimationFrame(() => {
      el.focus();
      const newStart = start + prefix.length;
      el.setSelectionRange(newStart, newStart + inner.length);
    });
  };

  const toggleLinePrefix = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el || !value.trim()) {
      const nextVal = value ? `${value}\n${prefix}${fallbackText}` : `${prefix}${fallbackText}`;
      onChange(nextVal);
      return;
    }

    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;

    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    let lineEnd = value.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = value.length;

    const block = value.slice(lineStart, lineEnd);
    const lines = block.split("\n");

    const allHavePrefix = lines.every((l) => l.trimStart().startsWith(prefix.trim()));
    const transformed = lines
      .map((l) => {
        if (allHavePrefix) {
          return l.replace(new RegExp(`^\\s*${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), "");
        }
        const stripped = l.replace(/^\s*(?:#{1,3}\s+|>\s+|[-*•]\s+|\d+[\.\)]\s+)?/, "");
        return `${prefix}${stripped}`;
      })
      .join("\n");

    const updated = value.slice(0, lineStart) + transformed + value.slice(lineEnd);
    onChange(updated);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + transformed.length);
    });
  };

  const handleInsertDivider = () => {
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? value.length;
    const before = value.slice(0, pos).trimEnd();
    const after = value.slice(pos).trimStart();
    const divider = before ? `\n\n---\n\n` : `---\n\n`;
    onChange(`${before}${divider}${after}`);
    requestAnimationFrame(() => el?.focus());
  };

  const handleAutoFormat = () => {
    if (!value.trim()) return;
    setPreviousValue(value);
    const formatted = smartAutoFormatText(value);
    onChange(formatted);
    setFormattedNotice(true);
    setTimeout(() => setFormattedNotice(false), 2200);
  };

  const handleUndoFormat = () => {
    if (previousValue !== null) {
      onChange(previousValue);
      setPreviousValue(null);
    }
  };

  const handleBulletList = () => {
    if (!value.trim()) {
      onChange(
        templateMode === "strategy"
          ? "• **HTF Bias:** \n• **Key Level / Liquidity:** \n• **Entry Trigger:** \n• **Stop Loss & Target:** "
          : "• **Entry Trigger:** \n• **In-Trade Emotions:** \n• **Exit Execution:** \n• **Key Lesson:** "
      );
      return;
    }
    const el = textareaRef.current;
    const hasSelection = el && el.selectionStart !== el.selectionEnd;
    if (hasSelection) {
      toggleLinePrefix("• ", "Rule point");
      return;
    }
    const lines = value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => (l.startsWith("#") || l.startsWith(">") ? l : `• ${l.replace(/^(\d+[\.\)]|\-|\*|•)\s*/, "")}`));
    onChange(lines.join("\n"));
  };

  const handleNumberedList = () => {
    if (!value.trim()) {
      onChange(
        templateMode === "strategy"
          ? "1. **Setup Criteria:** \n2. **Confluence Check:** \n3. **Entry Execution:** \n4. **SL & Exit Discipline:** "
          : "1. **Setup Criteria:** \n2. **Stop Loss & Target:** \n3. **Emotional State:** \n4. **Review:** "
      );
      return;
    }
    const lines = value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    let idx = 1;
    const formatted = lines.map((l) => {
      if (l.startsWith("#") || l.startsWith(">") || /^---/.test(l)) {
        idx = 1;
        return l;
      }
      return `${idx++}. ${l.replace(/^(\d+[\.\)]|\-|\*|•)\s*/, "")}`;
    });
    onChange(formatted.join("\n"));
  };

  const handleInsertTemplate = () => {
    const template =
      templateMode === "strategy"
        ? `### Time Window & Market Regime
1. **Active Window:** Trade strictly during \`9:15 AM\` – \`11:00 AM\` (avoid chop).

### Confluence & Entry Trigger
2. **Primary Anchor:** Align with \`PDC\` / \`HTF\` Order Block (` + "`OB`" + `) or \`S&R\` zone.
3. **Execution:** Enter \`CE\` on liquidity sweep at support, or \`PE\` on rejection at resistance.

### Risk & Exit Rules
4. **Stop Loss & Target:** Fixed \`SL\` behind structure. Hold strictly to \`TP\` or \`SL\`.

> **Golden Rule:** Never move \`SL\` wider or average a losing trade.`
        : "1. **Setup & Trigger:** \n2. **Risk & Position Size:** \n3. **Trade Management (In-Trade):** \n4. **Exit & Rule Adherence:** \n5. **Key Psychology / Lesson:** ";

    if (!value.trim()) {
      onChange(template);
    } else {
      onChange(`${value.trim()}\n\n${template}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        wrapSelection("**", "**", "bold text");
      } else if (key === "i") {
        e.preventDefault();
        wrapSelection("*", "*", "italic text");
      } else if (e.shiftKey && key === "h") {
        e.preventDefault();
        toggleLinePrefix("### ", "Section Heading");
      }
    }
  };

  return (
    <div className="space-y-1.5 w-full">
      {/* Label + Edit/Preview Switcher */}
      <div className="flex items-center justify-between gap-2 px-0.5 flex-wrap">
        {label ? (
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
            {label}
          </span>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-1.5">
          {/* Edit / Preview Pill */}
          <div className="flex items-center p-0.5 rounded-lg bg-surface border border-border-solid">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                mode === "edit"
                  ? "bg-accent text-white shadow-xs"
                  : "text-dim hover:text-clean"
              }`}
            >
              <Pencil className="h-2.5 w-2.5" />
              <span>Write</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              disabled={!value.trim()}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer disabled:opacity-40 ${
                mode === "preview"
                  ? "bg-accent text-white shadow-xs"
                  : "text-dim hover:text-clean"
              }`}
            >
              <Eye className="h-2.5 w-2.5" />
              <span>Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleAutoFormat}
            disabled={!value.trim()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-linear-to-r from-accent to-ai text-white hover:opacity-90 active:scale-95 transition-all shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="Smart Auto-Format: detects headings, bolds step titles, highlights times & SL/TP/OB/VWAP terms"
          >
            {formattedNotice ? (
              <>
                <Check className="h-3 w-3" /> Formatted!
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3" /> Auto-Format
              </>
            )}
          </button>

          {previousValue !== null && (
            <button
              type="button"
              onClick={handleUndoFormat}
              className="h-6 px-2 rounded-md bg-surface border border-border-solid hover:bg-elevated flex items-center gap-1 text-dim hover:text-clean text-[10px] font-semibold transition-colors cursor-pointer"
              title="Undo Auto-Format"
            >
              <Undo2 className="h-3 w-3" />
              <span className="hidden sm:inline">Undo</span>
            </button>
          )}
        </div>
      </div>

      {/* Rich Formatting Toolbar (visible in Write mode) */}
      {mode === "edit" && (
        <div className="flex items-center justify-between gap-1 px-1.5 py-1 rounded-xl bg-surface/80 border border-border-solid/70 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => toggleLinePrefix("### ", "Section Heading")}
              className="h-6 px-1.5 rounded-md hover:bg-elevated flex items-center gap-1 text-dim hover:text-clean text-[10px] font-bold transition-colors cursor-pointer"
              title="Heading (### Heading)"
            >
              <Heading className="h-3 w-3 text-accent" />
              <span>H</span>
            </button>

            <button
              type="button"
              onClick={() => wrapSelection("**", "**", "bold text")}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Bold (**text**) — Ctrl+B"
            >
              <Bold className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => wrapSelection("*", "*", "italic text")}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Italic (*text*) — Ctrl+I"
            >
              <Italic className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => wrapSelection("==", "==", "important")}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-warn transition-colors cursor-pointer"
              title="Highlight (==text==)"
            >
              <Highlighter className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => wrapSelection("`", "`", "9:15 AM")}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-accent transition-colors cursor-pointer"
              title="Tag / Price / Time Pill (`tag`)"
            >
              <Code className="h-3 w-3" />
            </button>

            <span className="h-3.5 w-px bg-border-solid mx-0.5" />

            <button
              type="button"
              onClick={() => toggleLinePrefix("> ", "Golden discipline rule")}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Callout / Rule Quote (> text)"
            >
              <Quote className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={handleNumberedList}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Numbered List (1. 2. 3.)"
            >
              <ListOrdered className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={handleBulletList}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Bullet List (•)"
            >
              <List className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={handleInsertDivider}
              className="h-6 w-6 rounded-md hover:bg-elevated flex items-center justify-center text-dim hover:text-clean transition-colors cursor-pointer"
              title="Insert Section Divider (---)"
            >
              <Minus className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleInsertTemplate}
              className="h-6 px-2 rounded-md bg-card border border-border-solid/60 hover:bg-elevated flex items-center gap-1 text-dim hover:text-clean text-[10px] font-semibold transition-colors cursor-pointer"
              title={
                templateMode === "strategy"
                  ? "Insert Structured Strategy Playbook Template"
                  : "Insert Trade Reflection Template"
              }
            >
              <FileText className="h-3 w-3 text-accent" />
              <span>Template</span>
            </button>

            {value.trim() && (
              <button
                type="button"
                onClick={() => {
                  setPreviousValue(value);
                  onChange("");
                }}
                className="h-6 w-6 rounded-md hover:bg-loss/15 hover:text-loss flex items-center justify-center text-dim transition-colors cursor-pointer"
                title="Clear text"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Editor or Rich Live Preview */}
      <div className="relative rounded-xl border border-border-solid bg-surface/70 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 transition-all overflow-hidden shadow-inner">
        {mode === "preview" ? (
          <div className="p-3.5 min-h-[120px] max-h-[340px] overflow-y-auto">
            {value.trim() ? (
              <RichTextViewer content={value} />
            ) : (
              <p className="text-xs text-dim italic">Nothing to preview yet.</p>
            )}
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            value={value}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              onChange(e.target.value);
              adjustHeight();
            }}
            placeholder={placeholder}
            rows={minRows}
            className={`w-full p-3 bg-transparent text-xs sm:text-sm text-clean placeholder:text-dim/60 focus:outline-none resize-none leading-relaxed transition-height duration-100 ${className}`}
          />
        )}

        {value.length > 0 && (
          <div className="flex items-center justify-between px-2.5 py-1 text-[9px] font-mono text-dim/70 bg-surface/40 border-t border-border-solid/40 select-none">
            <span>Ctrl+B Bold · Ctrl+I Italic · ### Heading</span>
            <span>
              {value.length} chars · {value.split(/\s+/).filter(Boolean).length} words
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
