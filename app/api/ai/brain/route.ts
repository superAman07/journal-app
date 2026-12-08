import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  listAllBrainMemories,
  upsertBrainMemory,
  syncSavedChatsToBrain,
} from "@/lib/services/ai-brain-service";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let memories = await listAllBrainMemories(session.user.id);

    // Auto-index existing saved chats if Brain is empty
    if (memories.length === 0) {
      const savedCount = await prisma.savedAIChat.count({ where: { userId: session.user.id } });
      if (savedCount > 0) {
        await syncSavedChatsToBrain(session.user.id);
        memories = await listAllBrainMemories(session.user.id);
      }
    }

    return NextResponse.json({ success: true, memories });
  } catch (error: any) {
    console.error("[GET /api/ai/brain] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load AI Brain memories" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    if (body?.action === "sync_saved_chats") {
      const synced = await syncSavedChatsToBrain(session.user.id);
      const memories = await listAllBrainMemories(session.user.id);
      return NextResponse.json({ success: true, synced, memories });
    }

    const { type = "STRATEGY_RULE", title, content, isPinned = false } = body;
    if (!title?.trim() || !content?.trim()) {
      return NextResponse.json(
        { error: "Title and content are required." },
        { status: 400 }
      );
    }

    const saved = await upsertBrainMemory(session.user.id, {
      type,
      title,
      content,
      isPinned: Boolean(isPinned),
    });

    const memories = await listAllBrainMemories(session.user.id);
    return NextResponse.json({ success: true, memory: saved, memories });
  } catch (error: any) {
    console.error("[POST /api/ai/brain] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save AI Brain memory" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, isPinned } = await req.json();
    if (!id) {
      return NextResponse.json({ error: "Memory ID is required." }, { status: 400 });
    }

    await prisma.aIInsight.updateMany({
      where: { id, userId: session.user.id },
      data: { isPinned: Boolean(isPinned) },
    });

    const memories = await listAllBrainMemories(session.user.id);
    return NextResponse.json({ success: true, memories });
  } catch (error: any) {
    console.error("[PATCH /api/ai/brain] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update AI Brain memory" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const clearAll = searchParams.get("all") === "true";

    if (clearAll) {
      await prisma.aIInsight.deleteMany({
        where: { userId: session.user.id },
      });
    } else if (id) {
      await prisma.aIInsight.deleteMany({
        where: { id, userId: session.user.id },
      });
    } else {
      return NextResponse.json({ error: "Memory ID or all=true is required." }, { status: 400 });
    }

    const memories = await listAllBrainMemories(session.user.id);
    return NextResponse.json({ success: true, memories });
  } catch (error: any) {
    console.error("[DELETE /api/ai/brain] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete AI Brain memory" },
      { status: 500 }
    );
  }
}
