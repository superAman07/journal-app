import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getUserTradingContext,
  buildTradingSystemPrompt,
  callNvidiaNIM,
  callGemini,
} from "@/lib/services/ai-coach-service";
import { resolveAIAgent } from "@/lib/services/ai-agents";
import {
  upsertBrainMemory,
  buildCompactBacktestMemoryContent,
  extractInlineMemoryTags,
} from "@/lib/services/ai-brain-service";
import {
  getUserEntitlements,
  consumeFreeAIQuotaOnSuccess,
} from "@/lib/services/subscription-service";
import { logUserActivity } from "@/lib/services/activity-service";

export const maxDuration = 60;

const hasNvidiaKey = () => {
  const k = process.env.NVIDIA_API_KEY;
  return Boolean(k && k !== "nvapi-YourNvidiaKeyHere" && k.startsWith("nvapi-"));
};

const hasGeminiKey = () => {
  const k = process.env.GEMINI_API_KEY;
  return Boolean(k && !k.startsWith("your_") && k.length > 10);
};

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const entitlements = await getUserEntitlements(session.user.id);
    if (!entitlements) {
      return NextResponse.json({ error: "User account not found" }, { status: 401 });
    }

    if (!entitlements.isPro && entitlements.quota.isCooldown) {
      return NextResponse.json(
        {
          error:
            "Free 24-hour AI chat limit reached (3/3 used). Upgrade to Pro for unlimited AI Coach messages or wait for your cooldown reset.",
          code: "AI_COOLDOWN_REACHED",
          quota: entitlements.quota,
        },
        { status: 402 }
      );
    }

    const body = await req.json();
    const {
      messages,
      tradeId,
      imageUrl,
      fileContext,
      provider = "Auto",
      model,
      agentId = "auto",
      clientLocalDate,
      screenshotAudit,
    } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "Messages array is required" }, { status: 400 });
    }

    const latestUserText =
      [...messages].reverse().find((m: any) => m?.role === "user")?.content || "";

    const tradingContext = await getUserTradingContext(session.user.id, String(latestUserText));

    let specificTrade = null;
    if (tradeId) {
      specificTrade = await prisma.trade.findFirst({
        where: { id: tradeId, userId: session.user.id },
        include: {
          emotions: true,
          mistakes: true,
          screenshots: true,
          strategy: true,
          ruleCompliance: true,
        },
      });
    }

    const resolvedAgent = resolveAIAgent({
      requestedAgent: agentId,
      latestUserMessage: String(latestUserText),
      hasFileContext: Boolean(fileContext?.digestText),
      hasSpecificTrade: Boolean(specificTrade),
      hasImage: Boolean(imageUrl),
    });

    const safeLocalDate =
      typeof clientLocalDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(clientLocalDate)
        ? clientLocalDate
        : new Date().toLocaleDateString("en-CA");

    const systemPrompt = buildTradingSystemPrompt(
      tradingContext,
      specificTrade,
      fileContext,
      resolvedAgent.profile,
      {
        todayDate: safeLocalDate,
        todayScreenshotCount: Number(screenshotAudit?.todayScreenshotCount ?? 0),
        pastScreenshotDates: Array.isArray(screenshotAudit?.pastScreenshotDates)
          ? screenshotAudit.pastScreenshotDates.map(String).slice(0, 12)
          : [],
      }
    );
    const preferredTemp = resolvedAgent.profile.preferredTemperature;

    let response;
    const errors: string[] = [];

    if (provider === "Google Gemini") {
      try {
        response = await callGemini(messages, systemPrompt, imageUrl, model, preferredTemp);
      } catch (err: any) {
        errors.push(`Gemini: ${err.message}`);
        if (hasNvidiaKey()) {
          try {
            response = await callNvidiaNIM(messages, systemPrompt, undefined, imageUrl, preferredTemp);
          } catch (nErr: any) {
            errors.push(`NVIDIA fallback: ${nErr.message}`);
          }
        }
      }
    } else if (provider === "NVIDIA NIM") {
      try {
        response = await callNvidiaNIM(messages, systemPrompt, model, imageUrl, preferredTemp);
      } catch (err: any) {
        errors.push(`NVIDIA: ${err.message}`);
        if (hasGeminiKey()) {
          try {
            response = await callGemini(messages, systemPrompt, imageUrl, undefined, preferredTemp);
          } catch (gErr: any) {
            errors.push(`Gemini fallback: ${gErr.message}`);
          }
        }
      }
    } else {
      // Auto Provider Selection:
      if (hasGeminiKey()) {
        try {
          response = await callGemini(messages, systemPrompt, imageUrl, undefined, preferredTemp);
        } catch (err: any) {
          errors.push(`Gemini: ${err.message}`);
        }
      }

      if (!response && hasNvidiaKey()) {
        try {
          response = await callNvidiaNIM(messages, systemPrompt, undefined, imageUrl, preferredTemp);
        } catch (err: any) {
          errors.push(`NVIDIA: ${err.message}`);
        }
      }
    }

    if (!response) {
      const configured = [
        hasGeminiKey() ? "Gemini" : null,
        hasNvidiaKey() ? "NVIDIA" : null,
      ].filter(Boolean);

      if (configured.length === 0) {
        throw new Error("No AI provider is configured. Add NVIDIA_API_KEY or GEMINI_API_KEY to your .env file.");
      }
      throw new Error(`AI providers temporarily unavailable: ${errors.join("; ")}`);
    }

    // 1. Automatically extract & persist inline [[MEMORY: ...]] insights emitted by AI Coach
    const { cleanedContent, memories } = extractInlineMemoryTags(response.content);
    const savedMemoryTitles: string[] = [];

    const memoryTasks: Promise<any>[] = [];

    // 2. Automatically persist compact backtest/file metrics into AI Second Brain whenever a file is analyzed
    if (fileContext?.name && fileContext?.digestText) {
      const compactSummary = buildCompactBacktestMemoryContent(String(fileContext.digestText));
      if (compactSummary) {
        const backtestTitle = fileContext.isBacktest
          ? `Backtest: ${String(fileContext.name).slice(0, 85)}`
          : `Data File: ${String(fileContext.name).slice(0, 85)}`;
        memoryTasks.push(
          upsertBrainMemory(session.user.id, {
            type: fileContext.isBacktest ? "BACKTEST" : "CHAT_SUMMARY",
            title: backtestTitle,
            content: compactSummary,
            isPinned: Boolean(fileContext.isBacktest),
          }).then((saved) => {
            if (saved) savedMemoryTitles.push(saved.title);
          })
        );
      }
    }

    for (const mem of memories.slice(0, 2)) {
      memoryTasks.push(
        upsertBrainMemory(session.user.id, mem).then((saved) => {
          if (saved) savedMemoryTitles.push(saved.title);
        })
      );
    }

    if (memoryTasks.length > 0) {
      await Promise.allSettled(memoryTasks);
    }

    // IMPORTANT: Deduct Free-tier AI quota ONLY AFTER a valid AI response succeeded.
    // Provider errors/unavailable states NEVER consume user chats.
    const updatedQuota = await consumeFreeAIQuotaOnSuccess(session.user.id);
    logUserActivity(
      session.user.id,
      "AI_CHAT",
      `${resolvedAgent.profile.name} (${response.provider})`
    );

    return NextResponse.json({
      success: true,
      message: cleanedContent,
      reasoning: response.reasoning || null,
      modelUsed: response.modelUsed,
      provider: response.provider,
      agentId: resolvedAgent.profile.id,
      agentName: `${resolvedAgent.profile.badgeEmoji} ${resolvedAgent.profile.name}`,
      autoRouted: resolvedAgent.autoRouted,
      capturedMemories: savedMemoryTitles,
      quota: updatedQuota,
    });
  } catch (error: any) {
    console.error("[POST /api/ai/chat] Error:", error);
    const msg = error.message || "Failed to process AI chat request";
    const status = msg.includes("429") || msg.includes("rate limit") ? 429 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
