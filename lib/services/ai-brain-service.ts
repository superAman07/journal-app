import { prisma } from "@/lib/prisma";

export type BrainMemoryType =
  | "BACKTEST"
  | "STRATEGY_RULE"
  | "PSYCHOLOGY"
  | "CHAT_SUMMARY"
  | "MILESTONE";

export interface BrainMemoryInput {
  type: BrainMemoryType | string;
  title: string;
  content: string;
  isPinned?: boolean;
  sourceChatId?: string;
}

export interface BrainMemoryItem {
  id: string;
  type: string;
  title: string;
  content: string;
  isPinned: boolean;
  sourceChatId: string | null;
  createdAt: string;
  updatedAt: string;
}

const MAX_MEMORIES_PER_USER = 60;
const MAX_CONTENT_CHARS = 750;
const MAX_TITLE_CHARS = 110;

function normalizeType(t: string): BrainMemoryType {
  const upper = (t || "").toUpperCase().trim();
  if (upper.includes("BACKTEST")) return "BACKTEST";
  if (upper.includes("RULE") || upper.includes("STRATEG")) return "STRATEGY_RULE";
  if (upper.includes("PSYCH") || upper.includes("MIND") || upper.includes("EMOT")) return "PSYCHOLOGY";
  if (upper.includes("MILESTONE") || upper.includes("GOAL")) return "MILESTONE";
  return "CHAT_SUMMARY";
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Saves or updates an AI Brain memory with strict deduplication and rolling retention cap.
 * Never throws so chat latency or UX is never disrupted.
 */
export async function upsertBrainMemory(
  userId: string,
  input: BrainMemoryInput
): Promise<BrainMemoryItem | null> {
  try {
    const cleanTitle = (input.title || "").trim().slice(0, MAX_TITLE_CHARS);
    const cleanContent = (input.content || "").trim().slice(0, MAX_CONTENT_CHARS);
    if (!cleanTitle || !cleanContent) return null;

    const cleanType = normalizeType(input.type);
    const targetKey = normalizeTitleKey(cleanTitle);

    const existingList = await prisma.aIInsight.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });

    // Deduplicate by matching normalized title OR same sourceChatId + type
    const match = existingList.find((item) => {
      if (
        input.sourceChatId &&
        item.sourceChatId === input.sourceChatId &&
        item.type === cleanType
      ) {
        return true;
      }
      return normalizeTitleKey(item.title) === targetKey && item.type === cleanType;
    });

    let saved;
    if (match) {
      saved = await prisma.aIInsight.update({
        where: { id: match.id },
        data: {
          title: cleanTitle,
          content: cleanContent,
          type: cleanType,
          isPinned: input.isPinned ?? match.isPinned,
          sourceChatId: input.sourceChatId ?? match.sourceChatId,
        },
      });
    } else {
      saved = await prisma.aIInsight.create({
        data: {
          userId,
          type: cleanType,
          title: cleanTitle,
          content: cleanContent,
          isPinned: Boolean(input.isPinned),
          sourceChatId: input.sourceChatId || null,
          isRead: true,
        },
      });

      // Rolling cap: prune oldest unpinned memories beyond MAX_MEMORIES_PER_USER
      const unpinned = existingList.filter((m) => !m.isPinned);
      if (unpinned.length >= MAX_MEMORIES_PER_USER) {
        const toDeleteIds = unpinned
          .slice(MAX_MEMORIES_PER_USER - 1)
          .map((m) => m.id);
        if (toDeleteIds.length > 0) {
          await prisma.aIInsight.deleteMany({
            where: { id: { in: toDeleteIds }, userId },
          });
        }
      }
    }

    return {
      id: saved.id,
      type: saved.type,
      title: saved.title,
      content: saved.content,
      isPinned: saved.isPinned,
      sourceChatId: saved.sourceChatId,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  } catch (err) {
    console.warn("[upsertBrainMemory] Failed safely:", err);
    return null;
  }
}

/**
 * Extracts compact deterministic summary lines from an analyzed spreadsheet/backtest digest.
 */
export function buildCompactBacktestMemoryContent(digestText: string): string {
  if (!digestText) return "";
  const lines = digestText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const selected: string[] = [];
  let inSection = false;
  for (const line of lines) {
    if (
      line.startsWith("[EXACT QUANT BACKTEST METRICS") ||
      line.startsWith("[MONTHLY BREAKDOWN]") ||
      line.startsWith("[DAY OF WEEK BREAKDOWN]") ||
      line.startsWith("[DIRECTION / SIDE BREAKDOWN]") ||
      line.startsWith("[TOP SETUPS / INSTRUMENTS]") ||
      line.startsWith("Columns Summary:")
    ) {
      inSection = true;
      selected.push(line);
      continue;
    }
    if (line.startsWith("[TOP 4") || line.startsWith("[WORST 4") || line.startsWith("[FIRST 10")) {
      inSection = false;
      continue;
    }
    if (inSection && (line.startsWith("•") || line.startsWith("Detected Columns"))) {
      selected.push(line);
    }
    if (selected.join("\n").length > MAX_CONTENT_CHARS) break;
  }

  const out = selected.length > 0 ? selected.join("\n") : lines.slice(0, 12).join("\n");
  return out.slice(0, MAX_CONTENT_CHARS);
}

/**
 * Parses and strips `[[MEMORY: {...}]]` tags emitted by the AI coach cleanly.
 */
export function extractInlineMemoryTags(rawContent: string): {
  cleanedContent: string;
  memories: BrainMemoryInput[];
} {
  if (!rawContent) return { cleanedContent: "", memories: [] };

  const memories: BrainMemoryInput[] = [];
  const tagRegex = /\[\[MEMORY:\s*(\{[\s\S]*?\})\s*\]\]/gi;

  const cleanedContent = rawContent
    .replace(tagRegex, (_full, jsonPart) => {
      try {
        const cleanJson = jsonPart.replace(/,\s*([}\]])/g, "$1").trim();
        const parsed = JSON.parse(cleanJson);
        if (parsed && typeof parsed.title === "string" && typeof parsed.content === "string") {
          memories.push({
            type: String(parsed.type || "CHAT_SUMMARY"),
            title: parsed.title,
            content: parsed.content,
          });
        }
      } catch {
        // Ignore malformed inline memory JSON gracefully
      }
      return "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { cleanedContent, memories };
}

/**
 * Scans existing SavedAIChat records in PostgreSQL and indexes backtests + high-signal chat takeaways
 * into AIInsight without calling an external LLM (fast, zero-cost, idempotent).
 */
export async function syncSavedChatsToBrain(userId: string): Promise<number> {
  try {
    const savedChats = await prisma.savedAIChat.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 30,
    });

    if (savedChats.length === 0) return 0;

    let addedCount = 0;

    for (const chat of savedChats) {
      const msgs = Array.isArray(chat.messages) ? (chat.messages as any[]) : [];
      if (msgs.length === 0) continue;

      // 1. Index any Excel/CSV/File backtest attachments present in saved chat history
      for (const m of msgs) {
        if (m?.fileAttachment?.name && m?.fileAttachment?.digestText) {
          const compact = buildCompactBacktestMemoryContent(String(m.fileAttachment.digestText));
          if (compact) {
            const saved = await upsertBrainMemory(userId, {
              type: "BACKTEST",
              title: `Backtest: ${String(m.fileAttachment.name).slice(0, 85)}`,
              content: compact,
              isPinned: true,
              sourceChatId: chat.id,
            });
            if (saved) addedCount++;
          }
        }
      }

      // 2. Index substantive multi-turn saved sessions into concise CHAT_SUMMARY memory
      const userTurns = msgs.filter(
        (m) => m?.role === "user" && typeof m?.content === "string" && m.content.trim().length > 12
      );
      const assistantTurns = msgs.filter(
        (m) =>
          m?.role === "assistant" &&
          typeof m?.content === "string" &&
          !m.content.startsWith("💡") &&
          !m.content.startsWith("Welcome to your Trading Psychology") &&
          !m.content.startsWith("Welcome to your AI Trading Desk")
      );

      if (userTurns.length >= 2 && assistantTurns.length >= 1) {
        const topicSnippet = userTurns
          .slice(0, 2)
          .map((u) => u.content.replace(/\s+/g, " ").trim().slice(0, 140))
          .join(" | ");

        const latestCoachTakeaway = assistantTurns[assistantTurns.length - 1].content
          .replace(/```[\s\S]*?```/g, "") // strip visual JSON codeblocks
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 420);

        if (latestCoachTakeaway) {
          const saved = await upsertBrainMemory(userId, {
            type: "CHAT_SUMMARY",
            title: `Session (${chat.updatedAt.toISOString().split("T")[0]}): ${chat.title.slice(0, 70)}`,
            content: `Topics: ${topicSnippet}\nKey Coach Guidance: ${latestCoachTakeaway}`,
            sourceChatId: chat.id,
          });
          if (saved) addedCount++;
        }
      }
    }

    return addedCount;
  } catch (err) {
    console.warn("[syncSavedChatsToBrain] Error:", err);
    return 0;
  }
}

/**
 * Retrieves the most relevant AI Brain memories for the current prompt under a fixed compact ceiling (~2.5 KB).
 * Auto-indexes existing SavedAIChat rows once if AIInsight is empty.
 */
export async function recallRelevantBrainMemories(
  userId: string,
  queryText = "",
  maxMemories = 10
): Promise<BrainMemoryItem[]> {
  try {
    let rows = await prisma.aIInsight.findMany({
      where: { userId },
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
    });

    // One-time automatic backfill from existing DB saved chats if Brain is empty
    if (rows.length === 0) {
      const savedChatCount = await prisma.savedAIChat.count({ where: { userId } });
      if (savedChatCount > 0) {
        await syncSavedChatsToBrain(userId);
        rows = await prisma.aIInsight.findMany({
          where: { userId },
          orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
        });
      }
    }

    if (rows.length === 0) return [];

    const queryTokens = queryText
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);

    const scored = rows.map((row, idx) => {
      let score = 0;
      if (row.isPinned) score += 25;
      if (row.type === "BACKTEST") score += 12;
      if (row.type === "STRATEGY_RULE" || row.type === "PSYCHOLOGY") score += 6;
      // Recency boost
      score += Math.max(0, 10 - idx * 0.5);

      if (queryTokens.length > 0) {
        const haystack = `${row.title} ${row.content}`.toLowerCase();
        for (const token of queryTokens) {
          if (haystack.includes(token)) score += 8;
        }
      }

      return { row, score };
    });

    scored.sort((a, b) => b.score - a.score);

    const selected = scored.slice(0, maxMemories).map(({ row }) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      content: row.content,
      isPinned: row.isPinned,
      sourceChatId: row.sourceChatId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    return selected;
  } catch (err) {
    console.warn("[recallRelevantBrainMemories] Error:", err);
    return [];
  }
}

export async function listAllBrainMemories(userId: string): Promise<BrainMemoryItem[]> {
  const rows = await prisma.aIInsight.findMany({
    where: { userId },
    orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
  });

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    content: r.content,
    isPinned: r.isPinned,
    sourceChatId: r.sourceChatId,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}
