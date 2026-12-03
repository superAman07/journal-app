"use client";

import React from "react";

/**
 * Strips Markdown formatting tokens into clean readable text for compact card summaries.
 */
export function stripRichFormatting(text: string): string {
  if (!text) return "";
  return text
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/^([-*_]){3,}\s*$/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/==(.+?)==/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function parseInlineTokens(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|==[^=\n]+?==|`[^`\n]+?`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-bold text-clean">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("==") && token.endsWith("==")) {
      nodes.push(
        <mark
          key={key++}
          className="px-1 py-0.5 rounded bg-warn/15 text-warn font-semibold"
        >
          {token.slice(2, -2)}
        </mark>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key++} className="italic text-soft/90">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <span
          key={key++}
          className="inline-block px-1.5 py-0.2 rounded bg-elevated border border-border-solid/60 font-mono text-[11px] font-semibold text-accent mx-0.5"
        >
          {token.slice(1, -1)}
        </span>
      );
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function RichTextViewer({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  if (!content || !content.trim()) return null;

  const lines = content.split(/\r?\n/);

  return (
    <div className={`space-y-2 text-xs sm:text-[13px] text-soft leading-relaxed ${className}`}>
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();

        if (!line) {
          return <div key={idx} className="h-1" />;
        }

        // Horizontal rule
        if (/^([-*_]){3,}$/.test(line)) {
          return <hr key={idx} className="border-border-solid/60 my-2" />;
        }

        // Headings (#, ##, ###)
        if (line.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="text-xs sm:text-[13px] font-bold uppercase tracking-wider text-accent pt-2 pb-0.5 flex items-center gap-2"
            >
              <span className="h-3.5 w-1 rounded-full bg-accent shrink-0" />
              <span>{parseInlineTokens(line.slice(4))}</span>
            </h4>
          );
        }

        if (line.startsWith("## ")) {
          return (
            <h3
              key={idx}
              className="text-sm font-bold text-clean pt-2 pb-0.5 border-b border-border-solid/40"
            >
              {parseInlineTokens(line.slice(3))}
            </h3>
          );
        }

        if (line.startsWith("# ")) {
          return (
            <h2
              key={idx}
              className="text-sm sm:text-base font-extrabold text-clean pt-2 pb-1 border-b border-border-solid/60"
            >
              {parseInlineTokens(line.slice(2))}
            </h2>
          );
        }

        // Blockquote / Callout
        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-accent bg-accent/10 px-3 py-2 rounded-r-xl text-xs text-soft leading-relaxed my-1"
            >
              {parseInlineTokens(line.slice(2))}
            </blockquote>
          );
        }

        // Numbered List (1. ..., 2. ...)
        const numMatch = line.match(/^(\d+)[\.\)]\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-0.5">
              <span className="mt-0.5 h-5 min-w-5 px-1 rounded-md bg-accent/15 text-accent border border-accent/25 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                {numMatch[1]}
              </span>
              <div className="flex-1 leading-relaxed">{parseInlineTokens(numMatch[2])}</div>
            </div>
          );
        }

        // Bullet List (- , * , • )
        const bulletMatch = line.match(/^(?:[-*•])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
              <div className="flex-1 leading-relaxed">{parseInlineTokens(bulletMatch[1])}</div>
            </div>
          );
        }

        // Standard paragraph
        return (
          <p key={idx} className="leading-relaxed">
            {parseInlineTokens(line)}
          </p>
        );
      })}
    </div>
  );
}
