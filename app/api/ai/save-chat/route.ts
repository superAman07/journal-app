import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  upsertBrainMemory,
  buildCompactBacktestMemoryContent,
} from "@/lib/services/ai-brain-service";

export const maxDuration = 60;

async function syncSavedMessagesToBrain(
  userId: string,
  chatId: string,
  chatTitle: string,
  messages: any[]
) {
  try {
    for (const m of messages) {
      if (m?.fileAttachment?.name && m?.fileAttachment?.digestText) {
        const compact = buildCompactBacktestMemoryContent(String(m.fileAttachment.digestText));
        if (compact) {
          await upsertBrainMemory(userId, {
            type: m.fileAttachment.isBacktest ? "BACKTEST" : "CHAT_SUMMARY",
            title: `${m.fileAttachment.isBacktest ? "Backtest" : "Data File"}: ${String(
              m.fileAttachment.name
            ).slice(0, 85)}`,
            content: compact,
            isPinned: Boolean(m.fileAttachment.isBacktest),
            sourceChatId: chatId,
          });
        }
      }
    }

    const userTurns = messages.filter(
      (m) => m?.role === "user" && typeof m?.content === "string" && m.content.trim().length > 12
    );
    const assistantTurns = messages.filter(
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
      const latestTakeaway = assistantTurns[assistantTurns.length - 1].content
        .replace(/```[\s\S]*?```/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 420);

      if (latestTakeaway) {
        await upsertBrainMemory(userId, {
          type: "CHAT_SUMMARY",
          title: `Session: ${(chatTitle || "Coaching Session").slice(0, 80)}`,
          content: `Topics: ${topicSnippet}\nKey Coach Guidance: ${latestTakeaway}`,
          sourceChatId: chatId,
        });
      }
    }
  } catch (err) {
    console.warn("[syncSavedMessagesToBrain] Failed safely:", err);
  }
}

function sanitizeMessages(messages: any[]): any[] {
  if (!Array.isArray(messages)) return [];
  return messages.map((m) => {
    const sanitized: any = {
      role: m.role === "assistant" ? "assistant" : "user",
      content: typeof m.content === "string" ? m.content : String(m.content || ""),
      timestamp:
        typeof m.timestamp === "string"
          ? m.timestamp
          : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      ...(typeof m.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.date)
        ? { date: m.date }
        : {}),
    };

    if (m.modelUsed) sanitized.modelUsed = String(m.modelUsed);

    if (m.reasoning && typeof m.reasoning === "string") {
      sanitized.reasoning =
        m.reasoning.length > 2000 ? m.reasoning.slice(0, 2000) + "..." : m.reasoning;
    }

    if (m.imageUrl && typeof m.imageUrl === "string") {
      // Keep compressed thumbnails up to 250KB; truncate raw giant uploads to safeguard DB
      sanitized.imageUrl =
        m.imageUrl.length > 250000 ? "[Screenshot Attached]" : m.imageUrl;
    }

    if (m.screenshotUrl && typeof m.screenshotUrl === "string") {
      sanitized.screenshotUrl =
        m.screenshotUrl.length > 250000 ? "[Screenshot Attached]" : m.screenshotUrl;
    }

    if (m.fileAttachment && typeof m.fileAttachment === "object") {
      sanitized.fileAttachment = {
        name: String(m.fileAttachment.name || "Uploaded File").slice(0, 120),
        fileType: String(m.fileAttachment.fileType || "xlsx").slice(0, 20),
        rowCount: Number(m.fileAttachment.rowCount || 0),
        sheetCount: Number(m.fileAttachment.sheetCount || 1),
        isBacktest: Boolean(m.fileAttachment.isBacktest),
        quickStats: m.fileAttachment.quickStats || undefined,
        digestText:
          typeof m.fileAttachment.digestText === "string"
            ? m.fileAttachment.digestText.slice(0, 15000)
            : "",
      };
    }

    return sanitized;
  });
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      id,
      title,
      tradeId,
      messages = [],
      chunkIndex,
      totalChunks,
      totalMessagesCount,
    } = body;

    const sanitizedMessages = sanitizeMessages(messages);
    const totalCount =
      typeof totalMessagesCount === "number"
        ? totalMessagesCount
        : sanitizedMessages.length;

    // Handle Chunked Save (chunkIndex > 0: append to existing session)
    if (typeof chunkIndex === "number" && chunkIndex > 0) {
      if (!id) {
        return NextResponse.json(
          { success: false, error: "Missing session ID for chunk append" },
          { status: 400 }
        );
      }

      const existing = await prisma.savedAIChat.findFirst({
        where: { id, userId: session.user.id },
      });

      if (!existing) {
        return NextResponse.json(
          { success: false, error: "Session record not found for chunk append" },
          { status: 404 }
        );
      }

      const currentMessages = Array.isArray(existing.messages)
        ? (existing.messages as any[])
        : [];
      const combinedMessages = [...currentMessages, ...sanitizedMessages];

      const updated = await prisma.savedAIChat.update({
        where: { id: existing.id },
        data: {
          messages: combinedMessages,
          messageCount: combinedMessages.length,
        },
      });

      const isFinalChunk =
        typeof totalChunks === "number" && chunkIndex >= totalChunks - 1;
      if (isFinalChunk) {
        await syncSavedMessagesToBrain(
          session.user.id,
          updated.id,
          updated.title,
          combinedMessages
        );
      }

      return NextResponse.json({
        success: true,
        chat: {
          id: updated.id,
          title: updated.title,
          tradeId: updated.tradeId || undefined,
          messageCount: updated.messageCount,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
    }

    // First chunk (chunkIndex === 0) or Full Save (chunkIndex === undefined)
    const isMultiChunkStart =
      typeof chunkIndex === "number" &&
      typeof totalChunks === "number" &&
      chunkIndex === 0 &&
      totalChunks > 1;

    if (id) {
      const existing = await prisma.savedAIChat.findFirst({
        where: { id, userId: session.user.id },
      });

      if (existing) {
        const updated = await prisma.savedAIChat.update({
          where: { id: existing.id },
          data: {
            title: title?.trim() || existing.title,
            tradeId: tradeId || null,
            messages: sanitizedMessages,
            messageCount: isMultiChunkStart ? sanitizedMessages.length : totalCount,
          },
        });

        if (!isMultiChunkStart) {
          await syncSavedMessagesToBrain(
            session.user.id,
            updated.id,
            updated.title,
            sanitizedMessages
          );
        }

        return NextResponse.json({
          success: true,
          chat: {
            id: updated.id,
            title: updated.title,
            tradeId: updated.tradeId || undefined,
            messageCount: updated.messageCount,
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          },
        });
      }
    }

    // New Session
    const created = await prisma.savedAIChat.create({
      data: {
        userId: session.user.id,
        title: title?.trim() || "Trading Coaching Session",
        tradeId: tradeId || null,
        messages: sanitizedMessages,
        messageCount: isMultiChunkStart ? sanitizedMessages.length : totalCount,
      },
    });

    if (!isMultiChunkStart) {
      await syncSavedMessagesToBrain(
        session.user.id,
        created.id,
        created.title,
        sanitizedMessages
      );
    }

    return NextResponse.json({
      success: true,
      chat: {
        id: created.id,
        title: created.title,
        tradeId: created.tradeId || undefined,
        messageCount: created.messageCount,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error("[/api/ai/save-chat] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to save chat" },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const chats = await prisma.savedAIChat.findMany({
      where: { userId: session.user.id },
      orderBy: { updatedAt: "desc" },
    });

    const formatted = chats.map((c) => {
      const msgs = Array.isArray(c.messages) ? (c.messages as any[]) : [];
      return {
        id: c.id,
        title: c.title,
        tradeId: c.tradeId || undefined,
        messageCount: msgs.length > 0 ? msgs.length : c.messageCount,
        messages: msgs,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    return NextResponse.json(
      { success: true, chats: formatted },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error: any) {
    console.error("[/api/ai/save-chat GET] Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load chats" },
      { status: 500 }
    );
  }
}

