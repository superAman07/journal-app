"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Send,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Brain,
  Bot,
  X,
  FileText,
  MessageSquare,
  ArrowDown,
  Square,
  Sparkles,
  Database,
  Bookmark,
  History,
  Plus,
  Trash2,
  Download,
  Check,
  Pencil,
  Copy,
  FileSpreadsheet,
  Pin,
  Clock,
  Crown,
} from "lucide-react";
import {
  AIQuotaState,
  formatRemainingDuration,
} from "@/lib/config/subscription-plans";
import { FormattedMessage } from "./formatted-message";
import { ReportCard } from "./report-card";
import { saveChatToDB, saveChatChunkToDB, deleteSavedChatFromDB } from "@/lib/actions/ai-chat-actions";
import {
  AI_STORAGE_KEYS,
  clearCoachDraftStorage,
  clearAllCoachStorage,
} from "@/lib/utils/ai-storage";
import {
  analyzeUploadedFile,
  AnalyzedFileAttachment,
} from "@/lib/utils/backtest-analyzer";
import type { BrainMemoryItem } from "@/lib/services/ai-brain-service";
import { AIAgentId, AI_AGENT_PROFILES } from "@/lib/services/ai-agents";

export interface TradeOption {
  id: string;
  instrument: string;
  date: string;
  outcome: string;
  pnl: number;
  setup: string;
  actualRR: number;
  expectedRR?: number;
  strategy?: { id: string; name: string; targetRR?: number | null } | null;
  actualEntry?: number;
  stopLoss?: number;
  target?: number;
  actualExit?: number;
  exitReason?: string;
  rulesFollowed?: boolean;
  ruleBreakReason?: string | null;
  mindsetBefore?: string | null;
  mindsetDuring?: string | null;
  mindsetAfter?: string | null;
  notes?: string | null;
  emotions?: { stage: string; emotion: string }[];
  mistakes?: { mistake: string }[];
  screenshots?: { url: string }[];
}

interface AIChatInterfaceProps {
  initialTrades?: TradeOption[];
  rulesCount?: number;
  initialSavedChats?: SavedChatSession[];
  currentUserId?: string;
  currentUserName?: string;
  isPro?: boolean;
  initialQuota?: AIQuotaState | null;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  modelUsed?: string;
  agentId?: string;
  agentName?: string;
  timestamp: string;
  date?: string;
  isTyping?: boolean;
  imageUrl?: string;
  screenshotUrl?: string;
  fileAttachment?: AnalyzedFileAttachment;
  capturedMemories?: string[];
}

export interface SavedChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  messages: Message[];
  tradeId?: string;
}

/**
 * Fast client-side image compression using canvas
 * Shrinks 5MB-10MB full resolution PNGs down to ~80KB-140KB sharp JPEGs
 * Prevents Vercel 4.5MB FUNCTION_PAYLOAD_TOO_LARGE and keeps chat storage fast
 */
function compressImageBase64(
  base64: string,
  maxWidth = 1400,
  quality = 0.8
): Promise<string> {
  if (!base64 || !base64.startsWith("data:image/")) return Promise.resolve(base64);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxWidth) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxWidth) / height);
            height = maxWidth;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(base64);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", quality);
        resolve(compressed || base64);
      } catch {
        resolve(base64);
      }
    };
    img.onerror = () => resolve(base64);
    img.src = base64;
  });
}

function getLocalDateStr(d = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function AIChatInterface({
  initialTrades = [],
  rulesCount = 0,
  initialSavedChats = [],
  currentUserId = "",
  currentUserName = "",
  isPro = true,
  initialQuota = null,
}: AIChatInterfaceProps) {
  const [quota, setQuota] = useState<AIQuotaState | null>(initialQuota);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (isPro || !quota?.isCooldown) return;
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, [isPro, quota?.isCooldown]);
  const traderFirstName = (currentUserName || "").trim().split(/\s+/)[0] || "";
  const [selectedAgent, setSelectedAgent] = useState<AIAgentId>("auto");
  const [activeTab, setActiveTab] = useState<"chat" | "report">("chat");
  const searchParams = useSearchParams();
  const preSelectedTradeId = searchParams.get("tradeId");

  const [selectedTradeId, setSelectedTradeId] = useState<string>(
    preSelectedTradeId || ""
  );
  const [provider, setProvider] = useState<"Auto" | "NVIDIA NIM" | "Google Gemini">("Auto");
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [expandedReasoning, setExpandedReasoning] = useState<{ [key: number]: boolean }>({});
  const [chartUrl, setChartUrl] = useState<string>("");

  const [savedSessions, setSavedSessions] = useState<SavedChatSession[]>(initialSavedChats);
  const [showSavedModal, setShowSavedModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savingStatus, setSavingStatus] = useState<string>("");
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<{ show: boolean; text: string }>({
    show: false,
    text: "",
  });
  const [currentChatId, setCurrentChatId] = useState<string>("");
  const [currentChatTitle, setCurrentChatTitle] = useState<string>("");
  const [lastSavedMessageCount, setLastSavedMessageCount] = useState<number>(0);
  const [localUpdatedAt, setLocalUpdatedAt] = useState<string>("");
  const [isSyncingChats, setIsSyncingChats] = useState(false);
  const [showPsychologyDetails, setShowPsychologyDetails] = useState(true);

  // Message Editing & Copying State
  const [editingMessageIdx, setEditingMessageIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState<string>("");
  const [copiedMessageIdx, setCopiedMessageIdx] = useState<number | null>(null);

  // Attached image & Excel/Backtest file state
  const [attachedImage, setAttachedImage] = useState<{
    url: string;
    name?: string;
  } | null>(null);
  const [attachedFile, setAttachedFile] = useState<AnalyzedFileAttachment | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [fileParseError, setFileParseError] = useState<string>("");
  const [previewFileModal, setPreviewFileModal] = useState<AnalyzedFileAttachment | null>(null);
  const [previewModalUrl, setPreviewModalUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dataFileInputRef = useRef<HTMLInputElement>(null);

  // AI Second Brain (Persistent Cross-Chat Memory) State
  const [brainMemories, setBrainMemories] = useState<BrainMemoryItem[]>([]);
  const [showBrainModal, setShowBrainModal] = useState(false);
  const [isBrainLoading, setIsBrainLoading] = useState(false);
  const [isSyncingBrain, setIsSyncingBrain] = useState(false);
  const [showAddBrainForm, setShowAddBrainForm] = useState(false);
  const [newBrainTitle, setNewBrainTitle] = useState("");
  const [newBrainContent, setNewBrainContent] = useState("");
  const [newBrainType, setNewBrainType] = useState("STRATEGY_RULE");

  const loadBrainMemories = async () => {
    setIsBrainLoading(true);
    try {
      const res = await fetch("/api/ai/brain");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) {
          setBrainMemories(data.memories);
        }
      }
    } catch {
      // ignore non-blocking fetch error
    } finally {
      setIsBrainLoading(false);
    }
  };

  useEffect(() => {
    loadBrainMemories();
  }, []);

  const selectedTrade = initialTrades.find((t) => t.id === selectedTradeId);

  useEffect(() => {
    if (selectedTradeId && selectedTrade?.screenshots && selectedTrade.screenshots.length > 0) {
      setChartUrl(selectedTrade.screenshots[0].url);
    } else {
      setChartUrl("");
    }
  }, [selectedTradeId, selectedTrade]);

  const buildWelcomeContent = () => {
    const salutation = traderFirstName ? `Welcome back, ${traderFirstName}.` : "Welcome.";
    return `${salutation} You are connected to your **AI Trading Desk**—privately scoped exclusively to your journal, strategies, rules, and Second Brain.\n\n**Desk Specialists Available:**\n- **Auto Desk** — Automatically routes your question to the right specialist below\n- **Head Mentor** — Executive performance debriefs & Live Auto-Journaling Co-Pilot\n- **Execution Auditor** — Chart structure, entry/SL geometry & Playbook rule compliance\n- **Trading Psychologist** — Before/During/After mindset & tilt prevention\n- **Quant Scientist** — Institutional Excel/CSV backtest & statistical edge audits\n- **Edge Architect** — Playbook rules, invalidation criteria & position sizing\n\nUpload a backtest sheet, paste a chart screenshot (\`Ctrl+V\`), ask to journal a trade, or pick a prompt above.`;
  };

  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      agentId: "mentor",
      agentName: "🧭 Head Performance Mentor",
      content: `Welcome to your AI Trading Desk${traderFirstName ? `, ${traderFirstName}` : ""} — privately scoped exclusively to your journal, strategies, rules, and Second Brain.\n\n**Desk Specialists Available:**\n- **Auto Desk** — Routes every prompt to the optimal specialist automatically\n- **Head Mentor** — Executive debriefs & Live Auto-Journaling Co-Pilot\n- **Execution Auditor** — Chart structure, entry/SL geometry & Playbook compliance\n- **Trading Psychologist** — 3-Phase mindset audits & tilt/FOMO intervention\n- **Quant Scientist** — Deep Excel/CSV backtest & statistical edge audits\n- **Edge Architect** — Playbook rules, invalidation & position sizing\n\nUpload a backtest file, paste a chart screenshot (\`Ctrl+V\`), ask to auto-journal today's trade, or choose a desk specialist above.`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      date: getLocalDateStr(),
    },
  ]);

  // Track if current conversation has unsaved changes compared to DB
  const hasUserMessages = messages.some((m) => m.role === "user");
  const hasUnsavedChanges = Boolean(
    hasUserMessages && (!currentChatId || messages.length > lastSavedMessageCount)
  );
  const isSaveDisabled = isSaving || !hasUnsavedChanges;

  // Collect all chart screenshots shared during this chat with their exact message date (never backfill missing dates as today)
  const sessionScreenshots = useMemo(() => {
    return messages
      .filter(
        (m) =>
          (m.imageUrl || m.screenshotUrl) &&
          String(m.imageUrl || m.screenshotUrl).startsWith("data:image/")
      )
      .map((m, idx) => ({
        url: (m.imageUrl || m.screenshotUrl)!,
        stage: idx === 0 ? "BEFORE_ENTRY" : "DURING_TRADE",
        caption: m.content ? m.content.slice(0, 40) : `Chart Screenshot ${idx + 1}`,
        date:
          typeof m.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.date)
            ? m.date
            : undefined,
      }));
  }, [messages]);

  // Restore persistent local draft chat from localStorage while keeping DB authoritative for saved sessions
  const hasHydratedDraftRef = useRef(false);
  const messagesRef = useRef<Message[]>(messages);
  const currentChatIdRef = useRef<string>(currentChatId);
  const lastSavedCountRef = useRef<number>(lastSavedMessageCount);
  const localUpdatedAtRef = useRef<string>(localUpdatedAt);
  const isGeneratingRef = useRef<boolean>(isGenerating);
  const isSavingRef = useRef<boolean>(isSaving);
  const isLocalRewindRef = useRef<boolean>(false);
  const lastSyncAtRef = useRef<number>(0);

  messagesRef.current = messages;
  currentChatIdRef.current = currentChatId;
  lastSavedCountRef.current = lastSavedMessageCount;
  localUpdatedAtRef.current = localUpdatedAt;
  isGeneratingRef.current = isGenerating;
  isSavingRef.current = isSaving;

  const saveDraftToLocalStorage = (
    msgs: Message[],
    chatId: string,
    title: string,
    savedCount?: number,
    updatedAt?: string
  ) => {
    const cleanMsgs = msgs.map((m) => ({ ...m, isTyping: false }));
    try {
      if (currentUserId) {
        localStorage.setItem(AI_STORAGE_KEYS.DRAFT_USER_ID, currentUserId);
      }
      localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT, JSON.stringify(cleanMsgs));
    } catch {
      // Quota fallback: retain all text & file summaries + latest 6 screenshots so conversation is never lost
      try {
        let keptImages = 0;
        const trimmed = [...cleanMsgs]
          .reverse()
          .map((m) => {
            if (m.imageUrl && m.imageUrl.startsWith("data:image/")) {
              if (keptImages < 6) {
                keptImages++;
                return m;
              }
              return { ...m, imageUrl: undefined };
            }
            return m;
          })
          .reverse();
        localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT, JSON.stringify(trimmed));
      } catch {
        // Last resort: text-only messages
        try {
          const textOnly = cleanMsgs.map(({ imageUrl: _i, screenshotUrl: _s, ...rest }) => rest);
          localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT, JSON.stringify(textOnly));
        } catch {
          // ignore if storage completely blocked
        }
      }
    }

    try {
      if (chatId) localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_ID, chatId);
      else localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_ID);

      if (title) localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_TITLE, title);
      else localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_TITLE);

      if (typeof savedCount === "number") {
        localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_SAVED_COUNT, String(savedCount));
      }

      if (updatedAt) {
        localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_UPDATED_AT, updatedAt);
      } else if (!chatId) {
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_UPDATED_AT);
      }
    } catch {
      // ignore
    }
  };

  const clearLocalDraftStorage = () => {
    isLocalRewindRef.current = false;
    clearCoachDraftStorage();
  };

  const reconcileActiveChatWithDB = (
    sessions: SavedChatSession[],
    options?: {
      chatId?: string;
      currentMsgs?: Message[];
      baseSavedCount?: number;
      baseUpdatedAt?: string;
      showToast?: boolean;
    }
  ): boolean => {
    const activeId = options?.chatId ?? currentChatIdRef.current;
    if (!activeId || !Array.isArray(sessions) || sessions.length === 0) return false;

    const curMsgs = options?.currentMsgs ?? messagesRef.current;
    const baseSavedCount = options?.baseSavedCount ?? lastSavedCountRef.current;
    const baseUpdatedAt = options?.baseUpdatedAt ?? localUpdatedAtRef.current;
    const showToast = options?.showToast ?? true;

    const dbMatch = sessions.find((s) => s.id === activeId);
    if (!dbMatch || !Array.isArray(dbMatch.messages) || dbMatch.messages.length === 0) {
      return false;
    }

    let rewindFlag = isLocalRewindRef.current;
    try {
      if (localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND) === "1") {
        rewindFlag = true;
      }
    } catch {}
    if (rewindFlag) return false;

    const dbMsgs = dbMatch.messages.map((m) => ({ ...m, isTyping: false }));
    const dbCount = dbMsgs.length;
    const dbTime = Date.parse(dbMatch.updatedAt || "") || 0;
    const localTime = Date.parse(baseUpdatedAt || "") || 0;

    // Identify any genuinely unsaved messages typed locally after this device's last known DB snapshot
    let unsavedTail: Message[] = [];
    if (baseSavedCount > 0 && curMsgs.length > baseSavedCount) {
      unsavedTail = curMsgs.slice(baseSavedCount);
    } else if (
      baseSavedCount === 0 &&
      curMsgs.length > dbCount &&
      dbCount > 0 &&
      curMsgs[dbCount - 1]?.content === dbMsgs[dbCount - 1]?.content
    ) {
      unsavedTail = curMsgs.slice(dbCount);
    }

    const dbHasNewerMessages = dbCount > curMsgs.length && unsavedTail.length === 0;
    const dbHasNewerTimestamp =
      dbTime > 0 && (localTime === 0 ? dbCount !== curMsgs.length : dbTime > localTime + 1500);
    const dbUpdatedWithLocalDraft = unsavedTail.length > 0 && dbCount > baseSavedCount && baseSavedCount > 0;

    if (!dbHasNewerMessages && !dbHasNewerTimestamp && !dbUpdatedWithLocalDraft) {
      return false;
    }

    // If legacy device has more messages without matching prefix and no timestamp/savedCount metadata, keep local safe
    if (baseSavedCount === 0 && localTime === 0 && curMsgs.length > dbCount && unsavedTail.length === 0) {
      return false;
    }

    const nextMessages = unsavedTail.length > 0 ? [...dbMsgs, ...unsavedTail] : dbMsgs;
    const nextUpdatedAt = dbMatch.updatedAt || new Date().toISOString();

    messagesRef.current = nextMessages;
    lastSavedCountRef.current = dbCount;
    localUpdatedAtRef.current = nextUpdatedAt;

    setMessages(nextMessages);
    setCurrentChatTitle(dbMatch.title);
    setLastSavedMessageCount(dbCount);
    setLocalUpdatedAt(nextUpdatedAt);
    saveDraftToLocalStorage(nextMessages, dbMatch.id, dbMatch.title, dbCount, nextUpdatedAt);

    if (showToast && dbCount !== curMsgs.length) {
      setSaveSuccessNotice({
        show: true,
        text:
          unsavedTail.length > 0
            ? `Synced ${dbCount} saved msgs from cloud + kept ${unsavedTail.length} unsaved local msg(s)`
            : `Synced latest "${dbMatch.title}" from cloud (${dbCount} msgs)`,
      });
      setTimeout(() => setSaveSuccessNotice({ show: false, text: "" }), 3500);
    }

    return true;
  };

  const refreshSavedChatsFromServer = async (force = false) => {
    if (isGeneratingRef.current || isSavingRef.current) return;
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < 4000) return;
    lastSyncAtRef.current = now;

    if (force) setIsSyncingChats(true);
    try {
      const res = await fetch("/api/ai/save-chat", {
        method: "GET",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.success || !Array.isArray(data.chats)) return;

      const freshChats: SavedChatSession[] = data.chats;
      setSavedSessions(freshChats);
      try {
        const cacheMeta = freshChats.map((s) => ({
          id: s.id,
          title: s.title,
          messageCount: s.messages?.length || s.messageCount,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          tradeId: s.tradeId,
        }));
        localStorage.setItem(AI_STORAGE_KEYS.SAVED_CHATS_META, JSON.stringify(cacheMeta));
      } catch {}

      reconcileActiveChatWithDB(freshChats, { showToast: true });
    } catch {
      // ignore offline or transient network failure silently
    } finally {
      if (force) setIsSyncingChats(false);
    }
  };

  // Sync saved chats from DB prop, with localStorage fallback for offline cache
  useEffect(() => {
    if (initialSavedChats && initialSavedChats.length > 0) {
      setSavedSessions(initialSavedChats);
      try {
        const cacheMeta = initialSavedChats.map((s) => ({
          id: s.id,
          title: s.title,
          messageCount: s.messages?.length || s.messageCount,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          tradeId: s.tradeId,
        }));
        localStorage.setItem(AI_STORAGE_KEYS.SAVED_CHATS_META, JSON.stringify(cacheMeta));
      } catch {}
      if (hasHydratedDraftRef.current) {
        reconcileActiveChatWithDB(initialSavedChats, { showToast: true });
      }
    } else {
      try {
        // Strictly scope offline fallback cache to the exact authenticated userId
        const storedUserId = localStorage.getItem(AI_STORAGE_KEYS.DRAFT_USER_ID);
        if (!currentUserId || storedUserId !== currentUserId) {
          if (storedUserId && currentUserId && storedUserId !== currentUserId) {
            clearAllCoachStorage();
          }
          setSavedSessions([]);
          return;
        }
        const cached =
          localStorage.getItem(AI_STORAGE_KEYS.SAVED_CHATS_META) ||
          localStorage.getItem(AI_STORAGE_KEYS.SAVED_CHATS_LEGACY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) setSavedSessions(parsed);
        }
      } catch (e) {
        console.error("Error loading cached chats:", e);
      }
    }
  }, [initialSavedChats, currentUserId]);

  useEffect(() => {
    try {
      // Account hygiene: if another user signed in on this device, clear previous user's local chat cache
      const storedUserId = localStorage.getItem(AI_STORAGE_KEYS.DRAFT_USER_ID);
      if (currentUserId && storedUserId && storedUserId !== currentUserId) {
        clearAllCoachStorage();
      }
      if (currentUserId) {
        localStorage.setItem(AI_STORAGE_KEYS.DRAFT_USER_ID, currentUserId);
      }

      let restoredMsgs: Message[] = [];
      const savedDraft =
        localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT) ||
        sessionStorage.getItem(AI_STORAGE_KEYS.TEMP_CHAT);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (Array.isArray(parsed) && parsed.length > 0) {
          restoredMsgs = parsed.map((m: Message) => ({ ...m, isTyping: false }));
          setMessages(restoredMsgs);
        }
      }

      const savedId =
        localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_ID) ||
        sessionStorage.getItem(AI_STORAGE_KEYS.TEMP_CHAT_ID) ||
        "";
      const savedCountRaw =
        localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_SAVED_COUNT) ||
        sessionStorage.getItem(AI_STORAGE_KEYS.TEMP_CHAT_SAVED_COUNT);
      const savedCountNum = savedCountRaw ? Number(savedCountRaw) : restoredMsgs.length;
      const savedUpdatedAt = localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_UPDATED_AT) || "";
      const savedRewindFlag = localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND) === "1";
      isLocalRewindRef.current = savedRewindFlag;

      if (savedId) {
        setCurrentChatId(savedId);
        currentChatIdRef.current = savedId;
        setLastSavedMessageCount(savedCountNum);
        lastSavedCountRef.current = savedCountNum;
        if (savedUpdatedAt) {
          setLocalUpdatedAt(savedUpdatedAt);
          localUpdatedAtRef.current = savedUpdatedAt;
        }
      }

      const savedTitle =
        localStorage.getItem(AI_STORAGE_KEYS.DRAFT_CHAT_TITLE) ||
        sessionStorage.getItem(AI_STORAGE_KEYS.TEMP_CHAT_TITLE);
      if (savedTitle) {
        setCurrentChatTitle(savedTitle);
      }

      const savedInputDraft = localStorage.getItem(AI_STORAGE_KEYS.DRAFT_INPUT);
      if (savedInputDraft) {
        setInput(savedInputDraft);
      }

      // Immediately reconcile stale local cache against DB SSR snapshot if a newer version exists
      if (savedId && initialSavedChats.length > 0) {
        reconcileActiveChatWithDB(initialSavedChats, {
          chatId: savedId,
          currentMsgs: restoredMsgs,
          baseSavedCount: savedCountNum,
          baseUpdatedAt: savedUpdatedAt,
          showToast: true,
        });
      }
    } catch (e) {
      console.error("Error restoring draft chat from localStorage:", e);
    } finally {
      hasHydratedDraftRef.current = true;
    }
  }, []);

  // Cross-device live sync: pull latest DB chats on mount (bypasses router cache) and when returning to this tab/device
  useEffect(() => {
    refreshSavedChatsFromServer(false);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      refreshSavedChatsFromServer(false);
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, []);

  // Auto-persist active browser conversation to localStorage on every change (never touches DB until user clicks Save)
  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
    if (messages.length > 1 || (messages.length === 1 && messages[0].role === "user")) {
      saveDraftToLocalStorage(
        messages,
        currentChatId,
        currentChatTitle,
        currentChatId ? lastSavedMessageCount : undefined,
        currentChatId ? localUpdatedAt : undefined
      );
    }
  }, [messages, currentChatId, currentChatTitle, lastSavedMessageCount, localUpdatedAt]);

  useEffect(() => {
    if (!hasHydratedDraftRef.current) return;
    try {
      if (input) localStorage.setItem(AI_STORAGE_KEYS.DRAFT_INPUT, input);
      else localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_INPUT);
    } catch {
      // ignore
    }
  }, [input]);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isUserScrolledUpRef = useRef(false);
  const [isUserScrolledUp, setIsUserScrolledUp] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const abortTypewriterRef = useRef<boolean>(false);
  const typewriterTimerRef = useRef<NodeJS.Timeout | null>(null);
  const stageTimerRef = useRef<NodeJS.Timeout[]>([]);

  const [aiStage, setAiStage] = useState<{
    text: string;
    icon: "db" | "sparkles" | "brain" | "bot";
  }>({
    text: "Retrieving trade records & discipline history...",
    icon: "db",
  });

  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // User is considered scrolled up if more than 70px from the bottom
    const scrolledUp = distanceFromBottom > 70;
    if (scrolledUp !== isUserScrolledUpRef.current) {
      isUserScrolledUpRef.current = scrolledUp;
      setIsUserScrolledUp(scrolledUp);
    }
  };

  const scrollToBottom = (force = false, smooth = false) => {
    if (!force && isUserScrolledUpRef.current) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    if (smooth) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom(false, false);
  }, [messages, isLoading]);

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    abortTypewriterRef.current = true;
    if (typewriterTimerRef.current) {
      clearTimeout(typewriterTimerRef.current);
      typewriterTimerRef.current = null;
    }

    stageTimerRef.current.forEach(clearTimeout);
    stageTimerRef.current = [];

    setIsLoading(false);
    setIsGenerating(false);

    setMessages((prev) => {
      const updated = [...prev];
      const last = updated[updated.length - 1];
      if (last && last.role === "assistant" && last.isTyping) {
        last.isTyping = false;
        if (!last.content.trim()) {
          last.content = "_Response stopped._";
        }
      }
      return updated;
    });
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf("image") !== -1) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;

        const reader = new FileReader();
        reader.onload = async (event) => {
          const rawBase64 = event.target?.result as string;
          if (rawBase64) {
            // Immediately compress on paste so memory & network remain light
            const compressed = await compressImageBase64(rawBase64, 1400, 0.8);
            setAttachedImage({
              url: compressed,
              name: `Screenshot_${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.jpg`,
            });
          }
        };
        reader.readAsDataURL(file);
        break;
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const rawBase64 = event.target?.result as string;
      if (rawBase64) {
        const compressed = await compressImageBase64(rawBase64, 1400, 0.8);
        setAttachedImage({
          url: compressed,
          name: file.name,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleDataFileProcess = async (file: File) => {
    setIsParsingFile(true);
    setFileParseError("");
    try {
      const analyzed = await analyzeUploadedFile(file);
      setAttachedFile(analyzed);
    } catch (err: any) {
      setFileParseError(err?.message || "Could not read this file. Please try .xlsx, .csv, .json, or .txt.");
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleDataFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    await handleDataFileProcess(file);
  };

  const handleDropFile = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        const rawBase64 = event.target?.result as string;
        if (rawBase64) {
          const compressed = await compressImageBase64(rawBase64, 1400, 0.8);
          setAttachedImage({ url: compressed, name: file.name });
        }
      };
      reader.readAsDataURL(file);
    } else {
      await handleDataFileProcess(file);
    }
  };

  const handleSaveChat = async (forceNew = false) => {
    if (messages.length <= 1 && messages[0].role === "assistant") return;

    try {
      setIsSaving(true);
      setSavingStatus("Optimizing data...");

      const firstUserMsg = messages.find((m) => m.role === "user");
      let fallbackTitle = firstUserMsg
        ? firstUserMsg.content.slice(0, 45).trim()
        : "Trading Coaching Session";
      if (fallbackTitle.length >= 45) fallbackTitle += "...";

      const isUpdating = !forceNew && Boolean(currentChatId);
      const titleToSave = isUpdating && currentChatTitle ? currentChatTitle : fallbackTitle;

      // 1. Client-Side Sanitize & Compress
      // Pre-compresses any existing large base64 images to guarantee < 150KB per image
      const sanitizedClientMessages = await Promise.all(
        messages.map(async (m) => {
          let img = m.imageUrl || m.screenshotUrl;
          if (img && img.startsWith("data:image/") && img.length > 200000) {
            img = await compressImageBase64(img, 1200, 0.75);
          }
          return {
            role: m.role,
            content: m.content || "",
            imageUrl: img || undefined,
            fileAttachment: m.fileAttachment || undefined,
            modelUsed: m.modelUsed,
            reasoning:
              m.reasoning && m.reasoning.length > 2000
                ? m.reasoning.slice(0, 2000) + "..."
                : m.reasoning,
            timestamp:
              m.timestamp ||
              new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            ...(typeof m.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.date)
              ? { date: m.date }
              : {}),
          };
        })
      );

      const totalMessages = sanitizedClientMessages.length;
      // 2. Dynamic Chunking: divide messages into safe chunks of 20 messages
      // This prevents Vercel FUNCTION_PAYLOAD_TOO_LARGE regardless of conversation length
      const CHUNK_SIZE = 20;
      const needsChunking = totalMessages > CHUNK_SIZE;

      let savedId = isUpdating ? currentChatId : "";
      let savedTitle = titleToSave;
      let finalResultChat: any = null;

      if (needsChunking) {
        const totalChunks = Math.ceil(totalMessages / CHUNK_SIZE);
        for (let i = 0; i < totalChunks; i++) {
          setSavingStatus(`Saving (${i + 1}/${totalChunks})...`);
          const chunk = sanitizedClientMessages.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);

          const res = await fetch("/api/ai/save-chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: savedId || undefined,
              title: titleToSave,
              tradeId: selectedTradeId || undefined,
              chunkIndex: i,
              totalChunks,
              messages: chunk,
              totalMessagesCount: totalMessages,
            }),
          });

          const chunkRes = await res.json();
          if (!res.ok || !chunkRes.success || !chunkRes.chat) {
            throw new Error(chunkRes.error || `Failed saving chunk ${i + 1} of ${totalChunks}`);
          }

          savedId = chunkRes.chat.id;
          savedTitle = chunkRes.chat.title;
          finalResultChat = chunkRes.chat;
        }
      } else {
        setSavingStatus("Saving to database...");
        const res = await fetch("/api/ai/save-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: isUpdating ? currentChatId : undefined,
            title: titleToSave,
            tradeId: selectedTradeId || undefined,
            messages: sanitizedClientMessages,
          }),
        });

        const result = await res.json();
        if (!res.ok || !result.success || !result.chat) {
          throw new Error(result.error || "Failed to save to database");
        }

        savedId = result.chat.id;
        savedTitle = result.chat.title;
        finalResultChat = result.chat;
      }

      isLocalRewindRef.current = false;
      try {
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND);
      } catch {}

      const savedUpdatedAt = finalResultChat?.updatedAt || new Date().toISOString();
      setCurrentChatId(savedId);
      setCurrentChatTitle(savedTitle);
      setLastSavedMessageCount(totalMessages);
      setLocalUpdatedAt(savedUpdatedAt);

      saveDraftToLocalStorage(
        sanitizedClientMessages,
        savedId,
        savedTitle,
        totalMessages,
        savedUpdatedAt
      );

      const newSession: SavedChatSession = {
        id: savedId,
        title: savedTitle,
        createdAt: finalResultChat.createdAt,
        updatedAt: finalResultChat.updatedAt,
        messageCount: totalMessages,
        messages: sanitizedClientMessages,
        tradeId: selectedTradeId || undefined,
      };

      setSavedSessions((prev) => {
        const existingIdx = prev.findIndex((s) => s.id === savedId);
        let updated: SavedChatSession[];
        if (existingIdx >= 0) {
          updated = [...prev];
          updated[existingIdx] = newSession;
        } else {
          updated = [newSession, ...prev];
        }

        try {
          const cacheMeta = updated.map((s) => ({
            id: s.id,
            title: s.title,
            messageCount: s.messageCount,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
            tradeId: s.tradeId,
          }));
          localStorage.setItem("trading_journal_saved_chats_meta", JSON.stringify(cacheMeta));
        } catch (storageErr) {
          console.warn("Storage quota exceeded for offline cache, saved safely to DB:", storageErr);
        }

        return updated;
      });

      setSaveSuccessNotice({
        show: true,
        text: isUpdating
          ? `Updated "${savedTitle}" in DB (${totalMessages} msgs)`
          : `Saved "${savedTitle}" to DB (${totalMessages} msgs)`,
      });
      setTimeout(() => setSaveSuccessNotice({ show: false, text: "" }), 3500);
    } catch (e: any) {
      console.error("Error saving chat session to DB:", e);
      setSaveSuccessNotice({
        show: true,
        text: `Error saving: ${e.message || "Request too large"}`,
      });
      setTimeout(() => setSaveSuccessNotice({ show: false, text: "" }), 5000);
    } finally {
      setIsSaving(false);
      setSavingStatus("");
    }
  };

  const handleLoadSession = (session: SavedChatSession) => {
    isLocalRewindRef.current = false;
    try {
      localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND);
    } catch {}

    const sessionMsgs = Array.isArray(session.messages) ? session.messages : [];
    setCurrentChatId(session.id);
    setCurrentChatTitle(session.title);
    setLastSavedMessageCount(sessionMsgs.length);
    setLocalUpdatedAt(session.updatedAt);
    saveDraftToLocalStorage(
      sessionMsgs,
      session.id,
      session.title,
      sessionMsgs.length,
      session.updatedAt
    );
    setMessages(sessionMsgs);
    if (session.tradeId) {
      setSelectedTradeId(session.tradeId);
    }
    setShowSavedModal(false);
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await deleteSavedChatFromDB(id);
    } catch (err) {
      console.error("Error deleting chat from DB:", err);
    }

    setSavedSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      try {
        const cacheMeta = updated.map((s) => ({
          id: s.id,
          title: s.title,
          messageCount: s.messageCount,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          tradeId: s.tradeId,
        }));
        localStorage.setItem("trading_journal_saved_chats_meta", JSON.stringify(cacheMeta));
      } catch {}
      return updated;
    });

    if (currentChatId === id) {
      isLocalRewindRef.current = false;
      setCurrentChatId("");
      setCurrentChatTitle("");
      setLastSavedMessageCount(0);
      setLocalUpdatedAt("");
      try {
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_ID);
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_TITLE);
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_SAVED_COUNT);
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_UPDATED_AT);
        localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND);
        sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT_ID);
        sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT_TITLE);
      } catch {}
    }
  };

  const handleExportSession = (session: SavedChatSession, e: React.MouseEvent) => {
    e.stopPropagation();
    const mdContent =
      `# ${session.title}\n*Saved: ${new Date(session.createdAt).toLocaleString()}*\n\n---\n\n` +
      session.messages
        .map(
          (m) =>
            `### **${m.role === "user" ? "You" : "AI Performance Coach"}** (${m.timestamp})\n\n${m.content}\n\n`
        )
        .join("---\n\n");

    const blob = new Blob([mdContent], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trading_coach_${session.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleNewChat = () => {
    clearLocalDraftStorage();
    setCurrentChatId("");
    setCurrentChatTitle("");
    setLastSavedMessageCount(0);
    setLocalUpdatedAt("");
    setInput("");
    setAttachedImage(null);
    setAttachedFile(null);
    setFileParseError("");
    setChartUrl("");
    setMessages([
      {
        role: "assistant",
        agentId: "mentor",
        agentName: "🧭 Head Performance Mentor",
        content: buildWelcomeContent(),
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        date: getLocalDateStr(),
      },
    ]);
  };

  const handleStartEdit = (idx: number, currentContent: string) => {
    if (isGenerating) return;
    setEditingMessageIdx(idx);
    setEditingText(currentContent);
  };

  const handleCancelEdit = () => {
    setEditingMessageIdx(null);
    setEditingText("");
  };

  const handleCopyMessage = (text: string, idx: number) => {
    try {
      navigator.clipboard.writeText(text);
      setCopiedMessageIdx(idx);
      setTimeout(() => setCopiedMessageIdx(null), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const executeAIRequest = async (
    historyContext: Message[],
    currentUserMsg: Message,
    imageToSend?: string
  ) => {
    abortTypewriterRef.current = false;
    stageTimerRef.current.forEach(clearTimeout);
    stageTimerRef.current = [];
    setIsGenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const activeFileAttachment =
      currentUserMsg.fileAttachment ||
      [...historyContext]
        .reverse()
        .find((m) => m.fileAttachment?.digestText)?.fileAttachment ||
      null;

    const activeSpecialistLabel =
      selectedAgent === "auto"
        ? activeFileAttachment
          ? "Quant Scientist"
          : "Desk Specialist"
        : AI_AGENT_PROFILES[selectedAgent].shortLabel;

    setAiStage({
      text: activeFileAttachment
        ? `${activeSpecialistLabel}: Analyzing ${activeFileAttachment.rowCount.toLocaleString()} rows & quant metrics...`
        : `${activeSpecialistLabel}: Retrieving your isolated trade & playbook context...`,
      icon: "db",
    });
    const t1 = setTimeout(() => {
      setAiStage({
        text: activeFileAttachment
          ? `${activeSpecialistLabel}: Auditing drawdowns, leaks & edge stability...`
          : `${activeSpecialistLabel}: Evaluating R:R execution & behavioral discipline...`,
        icon: "sparkles",
      });
    }, 900);
    const t2 = setTimeout(() => {
      setAiStage({ text: `${activeSpecialistLabel}: Formulating mentor verdict...`, icon: "brain" });
    }, 1800);
    stageTimerRef.current.push(t1, t2);

    setIsLoading(true);
    isUserScrolledUpRef.current = false;
    setIsUserScrolledUp(false);
    setTimeout(() => {
      scrollToBottom(true, true);
    }, 20);

    try {
      // Full Session Recall: Send all conversation turns from the very first user question till current
      // Excludes UI hints (💡) and skips the static assistant welcome greeting so history starts cleanly with user turn #1
      const validHistory = historyContext.filter((m) => !m.content.startsWith("💡"));
      const firstUserIdx = validHistory.findIndex((m) => m.role === "user");
      const sessionHistory = firstUserIdx !== -1 ? validHistory.slice(firstUserIdx) : [];

      // Deep Memory Recall with safe context window optimization:
      // If history exceeds 30 turns (e.g. 178 messages), keep first 2 turns (session inception & goal) + last 28 turns
      // Prevents network payload bloat, eliminates provider timeouts, and keeps AI sub-2s fast!
      let memoryHistory = sessionHistory;
      if (sessionHistory.length > 30) {
        const inception = sessionHistory.slice(0, 2);
        const recent = sessionHistory.slice(-28);
        memoryHistory = [...inception, ...recent];
      }

      const todayLocalDate = getLocalDateStr();
      const allConversationMsgs = [...historyContext, currentUserMsg];
      let todayScreenshotCount = 0;
      const pastDateSet = new Set<string>();

      for (const m of allConversationMsgs) {
        const hasImg = Boolean(
          (m.imageUrl && m.imageUrl.startsWith("data:image/")) ||
            (m.screenshotUrl && m.screenshotUrl.startsWith("data:image/"))
        );
        if (!hasImg) continue;
        if (m.date === todayLocalDate) {
          todayScreenshotCount++;
        } else {
          pastDateSet.add(m.date || "untagged earlier date");
        }
      }

      const apiMessages = [...memoryHistory, currentUserMsg].map((m) => {
        const msgDate =
          typeof m.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date : "";
        const dateLabel = msgDate
          ? msgDate === todayLocalDate
            ? `${msgDate} (TODAY)`
            : msgDate
          : "Earlier Date";
        const timeLabel = m.timestamp ? ` ${m.timestamp}` : "";
        const hasImg = Boolean(
          (m.imageUrl && m.imageUrl.startsWith("data:image/")) ||
            (m.screenshotUrl && m.screenshotUrl.startsWith("data:image/"))
        );
        const imgTag = hasImg
          ? ` | Chart Screenshot Attached (${msgDate || "earlier date"})`
          : "";
        const fileTag = m.fileAttachment
          ? `\n[Attached File: ${m.fileAttachment.name}, ${m.fileAttachment.rowCount} rows]`
          : "";

        return {
          role: m.role,
          content: `[${dateLabel}${timeLabel}${imgTag}]\n${m.content || ""}${fileTag}`,
        };
      });

      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          tradeId: selectedTradeId || undefined,
          imageUrl: imageToSend,
          fileContext: activeFileAttachment
            ? {
                name: activeFileAttachment.name,
                fileType: activeFileAttachment.fileType,
                rowCount: activeFileAttachment.rowCount,
                sheetCount: activeFileAttachment.sheetCount,
                isBacktest: activeFileAttachment.isBacktest,
                digestText: activeFileAttachment.digestText,
              }
            : undefined,
          provider,
          model: model || undefined,
          agentId: selectedAgent,
          clientLocalDate: todayLocalDate,
          screenshotAudit: {
            todayDate: todayLocalDate,
            todayScreenshotCount,
            pastScreenshotDates: Array.from(pastDateSet),
          },
        }),
        signal: controller.signal,
      });

      const data = await res.json();

      if (!res.ok) {
        if (data?.quota) {
          setQuota(data.quota);
        }
        throw new Error(data.error || "Failed to reach AI mentor");
      }

      if (data?.quota) {
        setQuota(data.quota);
      }

      stageTimerRef.current.forEach(clearTimeout);
      stageTimerRef.current = [];
      setIsLoading(false);

      if (abortTypewriterRef.current) return;

      const fullContent: string = data.message || "";
      const timestamp = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      const aiMsg: Message = {
        role: "assistant",
        content: "",
        reasoning: data.reasoning || undefined,
        modelUsed: data.modelUsed,
        agentId: data.agentId || undefined,
        agentName: data.agentName || undefined,
        timestamp,
        date: getLocalDateStr(),
        isTyping: true,
        capturedMemories:
          Array.isArray(data.capturedMemories) && data.capturedMemories.length > 0
            ? data.capturedMemories
            : undefined,
      };

      if (Array.isArray(data.capturedMemories) && data.capturedMemories.length > 0) {
        loadBrainMemories();
      }

      setMessages((prev) => [...prev, aiMsg]);

      // Natural, fast & smooth adaptive typewriter (completes in 1.5 - 2.5s regardless of length)
      await new Promise<void>((resolve) => {
        let currentLen = 0;
        const total = fullContent.length;

        // Dynamic speed based on total length
        const targetDuration = Math.min(2200, Math.max(500, total * 0.9));
        const tickDelay = 18;
        const totalTicks = Math.max(1, Math.floor(targetDuration / tickDelay));
        const baseStep = Math.max(2, Math.ceil(total / totalTicks));

        const typeNext = () => {
          if (abortTypewriterRef.current || currentLen >= total) {
            setMessages((prev) => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              if (last && last.role === "assistant") {
                if (!abortTypewriterRef.current) {
                  last.content = fullContent;
                }
                last.isTyping = false;
              }
              return updated;
            });
            setIsGenerating(false);
            resolve();
            return;
          }

          // Check if inside a visual code block
          const isInsideCode =
            fullContent.slice(0, currentLen).split("```").length % 2 === 0;

          const step = isInsideCode ? baseStep * 3 : baseStep;

          currentLen = Math.min(total, currentLen + step);

          setMessages((prev) => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last && last.role === "assistant") {
              last.content = fullContent.slice(0, currentLen);
            }
            return updated;
          });

          typewriterTimerRef.current = setTimeout(typeNext, tickDelay);
        };

        typeNext();
      });
    } catch (err: any) {
      setIsGenerating(false);
      if (err.name === "AbortError" || abortTypewriterRef.current) {
        setIsLoading(false);
        return;
      }

      console.error("AI Coach Error:", err);
      const rawMsg = err.message || "Connection issue";
      let friendlyMsg = "The AI is temporarily unavailable. Try switching providers using the toggle above, or retry in a moment.";

      if (rawMsg.includes("429") || rawMsg.includes("rate limit") || rawMsg.includes("quota")) {
        friendlyMsg = "The AI quota reached a temporary cooldown. Swapping to backup model...";
      } else if (rawMsg.includes("401") || rawMsg.includes("Unauthorized")) {
        friendlyMsg = "Session expired. Please refresh the page and sign in again.";
      } else if (rawMsg.includes("API key") || rawMsg.includes("not configured")) {
        friendlyMsg = "API key is not configured yet. Check your .env file.";
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `💡 **Quick Note:** ${friendlyMsg}\n\n*Remember: Capital preservation is rule #1. No revenge trade. Tomorrow is a fresh market.*`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          date: getLocalDateStr(),
        },
      ]);
    } finally {
      abortControllerRef.current = null;
      stageTimerRef.current.forEach(clearTimeout);
      stageTimerRef.current = [];
      setIsLoading(false);
      setIsGenerating(false);
    }
  };

  const handleSend = async (customText?: string) => {
    const textToSend = customText || input;
    if ((!textToSend.trim() && !attachedImage && !attachedFile) || isGenerating || isParsingFile) return;

    const imageToSend = attachedImage?.url || chartUrl || undefined;
    const fileToSend = !customText ? attachedFile || undefined : undefined;

    const defaultPrompt = fileToSend
      ? fileToSend.isBacktest
        ? `Run an extreme institutional quant analysis on "${fileToSend.name}" (${fileToSend.rowCount} trades): evaluate edge viability, Profit Factor, Max Drawdown & losing streaks, pinpoint losing days/hours/setups, stress-test outlier reliance, compare against my live DB performance, and suggest concrete filter optimizations with a visual breakdown.`
        : `Thoroughly analyze the uploaded file "${fileToSend.name}" (${fileToSend.rowCount} rows) and extract all key insights, patterns, anomalies, and actionable recommendations.`
      : attachedImage
      ? "Please review my chart screenshot."
      : "";

    const userMsg: Message = {
      role: "user",
      content: textToSend.trim() || defaultPrompt,
      imageUrl: attachedImage?.url || undefined,
      fileAttachment: fileToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      date: getLocalDateStr(),
    };

    const currentHistory = [...messages];
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) {
      setInput("");
      setAttachedFile(null);
      setFileParseError("");
    }
    setAttachedImage(null);
    setChartUrl("");

    await executeAIRequest(currentHistory, userMsg, imageToSend);
  };

  const handleSaveEditAndResend = async (idx: number) => {
    if (!editingText.trim() || isGenerating) return;

    const targetMsg = messages[idx];
    const preservedImageUrl = targetMsg.imageUrl;
    const preservedFileAttachment = targetMsg.fileAttachment;
    const newContent = editingText.trim();

    setEditingMessageIdx(null);
    setEditingText("");

    // Truncate messages to before this index (dropping all newer messages below)
    const historyBefore = messages.slice(0, idx);

    const updatedUserMsg: Message = {
      role: "user",
      content: newContent,
      imageUrl: preservedImageUrl,
      fileAttachment: preservedFileAttachment,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      date: getLocalDateStr(),
    };

    setMessages([...historyBefore, updatedUserMsg]);
    setLastSavedMessageCount(0);
    isLocalRewindRef.current = true;
    try {
      localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_SAVED_COUNT, "0");
      localStorage.setItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND, "1");
    } catch {}

    await executeAIRequest(historyBefore, updatedUserMsg, preservedImageUrl);
  };

  const toggleReasoning = (idx: number) => {
    setExpandedReasoning((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleSyncPastChatsToBrain = async () => {
    setIsSyncingBrain(true);
    try {
      const res = await fetch("/api/ai/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_saved_chats" }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setBrainMemories(data.memories);
      }
    } finally {
      setIsSyncingBrain(false);
    }
  };

  const handleTogglePinBrain = async (id: string, currentPinned: boolean) => {
    try {
      const res = await fetch("/api/ai/brain", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isPinned: !currentPinned }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setBrainMemories(data.memories);
      }
    } catch {}
  };

  const handleDeleteBrainMemory = async (id: string) => {
    try {
      const res = await fetch(`/api/ai/brain?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setBrainMemories(data.memories);
      }
    } catch {}
  };

  const handleAddManualBrainMemory = async () => {
    if (!newBrainTitle.trim() || !newBrainContent.trim()) return;
    setIsBrainLoading(true);
    try {
      const res = await fetch("/api/ai/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newBrainType,
          title: newBrainTitle.trim(),
          content: newBrainContent.trim(),
          isPinned: true,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) setBrainMemories(data.memories);
        setNewBrainTitle("");
        setNewBrainContent("");
        setShowAddBrainForm(false);
      }
    } finally {
      setIsBrainLoading(false);
    }
  };

  const quickPrompts = [
    {
      label: "📝 Auto-Journal Live Trade",
      prompt: `Act as my live Trade Journal Co-Pilot for TODAY (${getLocalDateStr()}): Review ONLY today's discussion and charts shared today (${getLocalDateStr()}), ignoring older days in this chat. Ask me any missing questions needed to complete today's Trade Journal (prices, PnL, rules followed, 3-phase mindset), and emit the interactive Draft Journal Card dated ${getLocalDateStr()} for my confirmation.`,
    },
    {
      label: "🎯 Auto-Detect Strategy Match",
      prompt: selectedTrade
        ? `Cross-check this trade (${selectedTrade.instrument}) against my Playbook strategies. Auto-detect which strategy matches this execution, verify if I followed all entry rules and target RR, and diagnose any deviation.`
        : "Examine all my Playbook strategies and setups in the database. Auto-detect which strategies are performing best, what my win rates are, and give me a complete edge audit.",
    },
    {
      label: "🧠 3-Phase Mindset Audit",
      prompt: selectedTrade
        ? `Review my 3-phase psychology journal for this trade (${selectedTrade.instrument}). Specifically evaluate my mindset Before entry, During the trade, and After exit. What emotional triggers or cognitive biases did I exhibit, and how can I improve my mental game?`
        : "Review the psychology notes and emotional arcs across my recent trades. What recurring emotional patterns (FOMO, hesitation, greed, anxiety) are affecting my profitability?",
    },
    {
      label: "🛑 Stopped out by a wick",
      prompt: selectedTrade
        ? `I just got wicked out on ${selectedTrade.instrument} with a ${selectedTrade.outcome} (${selectedTrade.pnl}). It reversed right after hitting my SL. Talk me down before I revenge trade.`
        : "I just got stopped out by a single tick wick at the bottom and the market exploded in my direction. I feel sick and want to enter again. Talk me down.",
    },
    {
      label: "🎯 Goal & Compounding Check",
      prompt:
        "Review my active Compounding Trading Goals from the database: evaluate my current actual capital vs. the planned curve (ahead or behind), tell me my exact next step profit target, and advise how I should manage risk right now.",
    },
    {
      label: "📉 Losing streak review",
      prompt: "I am currently in a losing streak. Examine my recent trade history from the DB and give me an honest, objective diagnosis: Is my setup failing, or is this standard market friction?",
    },
    {
      label: "⚔️ Daily discipline challenge",
      prompt: "Give me a tough discipline challenge for today to make sure I don't touch the broker terminal and preserve my mental capital for tomorrow.",
    },
    {
      label: "🎯 Risk:Reward critique",
      prompt: selectedTrade
        ? `Critique my execution on trade ${selectedTrade.instrument} (${selectedTrade.setup}). Planned vs actual RR. Where can I improve?`
        : "Analyze my recent risk-to-reward ratios and tell me if I'm letting winners run or cutting them too early.",
    },
  ];

  return (
    <div className="flex flex-col h-[calc(100dvh-10.2rem)] sm:h-[calc(100vh-5.2rem)] space-y-1.5 sm:space-y-2 min-h-0 w-full max-w-full overflow-x-hidden">
      {/* Unified Sleek Top Bar (Mobile-optimized two-tier on small screens, single-tier on desktop) */}
      <div className="card p-1.5 sm:p-2.5 rounded-xl sm:rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-1.5 sm:gap-2.5 shrink-0 border border-border/40 shadow-xs w-full max-w-full overflow-hidden">
        {/* Tier 1 on Mobile: View Switcher Tabs + Mobile Quick Actions */}
        <div className="flex items-center justify-between gap-1.5 sm:gap-2 w-full md:w-auto min-w-0 flex-wrap">
          <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 bg-surface border border-border-solid rounded-lg sm:rounded-xl shrink-0">
            <button
              onClick={() => setActiveTab("chat")}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === "chat"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-clean"
              }`}
            >
              <MessageSquare className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Coach</span>
            </button>
            <button
              onClick={() => setActiveTab("report")}
              className={`flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:px-3 sm:py-1.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === "report"
                  ? "bg-accent text-white shadow-xs"
                  : "text-muted hover:text-clean"
              }`}
            >
              <FileText className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Report</span>
            </button>
          </div>

          {!isPro && quota && !quota.isUnlimited && (
            <Link
              href="/pricing"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold border transition-colors shrink-0 ${
                quota.isCooldown
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                  : quota.remaining === 1
                  ? "bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300"
                  : "bg-surface border-border-solid text-soft hover:border-amber-500/40"
              }`}
              title="Free tier includes 3 valid AI chats per 24 hours. Provider errors do not count against your limit."
            >
              {quota.isCooldown ? (
                <>
                  <Clock className="h-3 w-3 text-amber-700 dark:text-amber-400" />
                  <span>
                    0/3 · Reset{" "}
                    {quota.resetAtIso
                      ? formatRemainingDuration(
                          Math.max(0, new Date(quota.resetAtIso).getTime() - nowTick)
                        )
                      : "24h"}
                  </span>
                </>
              ) : (
                <>
                  <Crown className="h-3 w-3 text-amber-400" />
                  <span>
                    {quota.remaining}/{quota.limit} Free Left
                  </span>
                </>
              )}
            </Link>
          )}

          {/* Mobile-Only Actions Row (Save, Saved, New) */}
          {activeTab === "chat" && (
            <div className="flex items-center gap-1 sm:hidden min-w-0 flex-wrap justify-end">
              <button
                onClick={handleNewChat}
                title="Start a fresh chat"
                className="h-7 w-7 rounded-lg bg-surface border border-border-solid text-accent hover:border-accent flex items-center justify-center cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>

              <button
                onClick={() => handleSaveChat(false)}
                disabled={isSaveDisabled}
                title={
                  !hasUnsavedChanges && currentChatId
                    ? "Conversation is saved and up to date in database"
                    : currentChatId
                    ? `Update (${messages.length} msgs)`
                    : "Save to DB"
                }
                className={`flex items-center gap-1 px-1.5 py-1 rounded-lg text-[10px] font-semibold border transition-all shrink-0 ${
                  isSaveDisabled
                    ? "bg-surface/50 border-border/40 text-muted/60 opacity-50 cursor-not-allowed"
                    : saveSuccessNotice.show
                    ? "bg-profit/20 text-profit border-profit/30 shadow-xs"
                    : currentChatId
                    ? "bg-surface text-ai border-border-solid hover:bg-ai/10 cursor-pointer"
                    : "bg-surface text-clean border-border-solid hover:border-accent cursor-pointer"
                }`}
              >
                {isSaving ? (
                  <RefreshCw className="h-3 w-3 animate-spin text-ai" />
                ) : saveSuccessNotice.show ? (
                  <Check className="h-3 w-3 text-profit" />
                ) : currentChatId && !hasUnsavedChanges ? (
                  <Check className="h-3 w-3 text-muted/60" />
                ) : (
                  <Bookmark className="h-3 w-3 text-ai" />
                )}
                <span>
                  {isSaving
                    ? "..."
                    : saveSuccessNotice.show
                    ? "Saved!"
                    : currentChatId && !hasUnsavedChanges
                    ? `${messages.length}`
                    : currentChatId
                    ? `Upd (${messages.length})`
                    : "Save"}
                </span>
              </button>

              <button
                onClick={() => {
                  loadBrainMemories();
                  setShowBrainModal(true);
                }}
                title="AI Second Brain: Persistent cross-chat memories & backtests"
                className="flex items-center gap-1 px-1.5 py-1 rounded-lg text-[10px] font-semibold bg-surface border border-border-solid text-ai hover:border-ai/40 cursor-pointer shrink-0"
              >
                <Brain className="h-3 w-3 text-ai" />
                {brainMemories.length > 0 && (
                  <span className="bg-ai/20 text-ai text-[9px] px-1 rounded-full font-mono font-bold">
                    {brainMemories.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  setShowSavedModal(true);
                  refreshSavedChatsFromServer(false);
                }}
                title="View saved coaching sessions"
                className="flex items-center gap-1 px-1.5 py-1 rounded-lg text-[10px] font-semibold bg-surface border border-border-solid text-soft hover:text-clean cursor-pointer shrink-0"
              >
                <History className="h-3 w-3 text-muted" />
                {savedSessions.length > 0 && (
                  <span className="bg-ai/20 text-ai text-[9px] px-1 rounded-full font-mono font-bold">
                    {savedSessions.length}
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Tier 2 on Mobile (Model Selector & Trade Focus) | Desktop Controls Right */}
        {activeTab === "chat" && (
          <div className="flex items-center gap-1.5 sm:gap-2 justify-between sm:justify-end w-full md:w-auto min-w-0">
            {/* AI Model Dropdown */}
            <div className="flex-1 sm:flex-initial flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl bg-surface border border-border-solid text-[11px] sm:text-xs hover:border-border-hover transition-colors min-w-0">
              <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-accent shrink-0" />
              <select
                value={provider}
                onChange={(e) => {
                  const p = e.target.value as "Auto" | "Google Gemini" | "NVIDIA NIM";
                  setProvider(p);
                  if (p === "Auto") setModel("");
                  else if (p === "Google Gemini") setModel("gemini-2.5-flash");
                  else if (p === "NVIDIA NIM") setModel("nvidia/nemotron-3.5-lightning-30b-a3b");
                }}
                className="bg-transparent text-clean font-semibold text-[11px] sm:text-xs outline-none cursor-pointer w-full min-w-0 truncate pr-1"
                title="Select AI Reasoning Engine"
              >
                <option value="Auto" className="bg-surface text-clean">⚡ Auto (Best)</option>
                <option value="Google Gemini" className="bg-surface text-clean">✨ Gemini Flash</option>
                <option value="NVIDIA NIM" className="bg-surface text-clean">🧠 Nemotron 3.5</option>
              </select>
            </div>

            {/* Trade Focus Selector */}
            {initialTrades.length > 0 && (
              <div className="flex-1 sm:flex-initial flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg sm:rounded-xl bg-surface border border-border-solid text-[11px] sm:text-xs hover:border-border-hover transition-colors min-w-0">
                <span className="text-dim text-[10px] sm:text-[11px] font-mono shrink-0">Focus:</span>
                <select
                  value={selectedTradeId}
                  onChange={(e) => setSelectedTradeId(e.target.value)}
                  className="bg-transparent text-clean font-semibold text-[11px] sm:text-xs outline-none cursor-pointer w-full min-w-0 truncate font-mono"
                  title="Focus AI context on a specific trade"
                >
                  <option value="" className="bg-surface text-clean">All Trades</option>
                  {initialTrades.map((t) => (
                    <option key={t.id} value={t.id} className="bg-surface text-clean">
                      {t.instrument} ({t.outcome} ₹{t.pnl})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Desktop Action Buttons Group (hidden on mobile, shown on sm:) */}
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <button
                onClick={handleNewChat}
                title="Start a fresh chat"
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-surface border border-border-solid text-soft hover:text-clean hover:border-accent transition-all cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-accent" />
                <span>New</span>
              </button>

              <div className="flex items-center rounded-xl border border-border-solid bg-surface overflow-hidden shrink-0">
                <button
                  onClick={() => handleSaveChat(false)}
                  disabled={isSaveDisabled}
                  title={
                    !hasUnsavedChanges && currentChatId
                      ? "Conversation is saved and up to date in database"
                      : currentChatId
                      ? `Update this saved conversation in DB (${messages.length} messages)`
                      : "Save this conversation permanently to database"
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    isSaveDisabled
                      ? "text-muted/60 opacity-50 cursor-not-allowed"
                      : saveSuccessNotice.show
                      ? "bg-profit/20 text-profit shadow-xs"
                      : currentChatId
                      ? "text-ai hover:text-clean hover:bg-ai/10 cursor-pointer"
                      : "text-soft hover:text-clean hover:bg-surface/80 cursor-pointer"
                  }`}
                >
                  {isSaving ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-ai" />
                      <span>{savingStatus || "Saving..."}</span>
                    </>
                  ) : saveSuccessNotice.show ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-profit" />
                      <span>Saved!</span>
                    </>
                  ) : currentChatId && !hasUnsavedChanges ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-muted/60" />
                      <span>Saved ({messages.length})</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-3.5 w-3.5 text-ai" />
                      <span>{currentChatId ? `Update (${messages.length})` : "Save"}</span>
                    </>
                  )}
                </button>

                {currentChatId && (
                  <button
                    onClick={() => handleSaveChat(true)}
                    disabled={isSaving || !hasUserMessages}
                    title="Save current messages as a new copy instead of updating existing session"
                    className="px-2 py-1.5 text-[11px] font-semibold text-muted hover:text-clean hover:bg-ai/10 border-l border-border-solid transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    + Copy
                  </button>
                )}
              </div>

              <button
                onClick={() => {
                  loadBrainMemories();
                  setShowBrainModal(true);
                }}
                title="AI Second Brain: Auto-remembered backtests, insights, and rules across all chats"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-surface border border-ai/30 text-ai hover:bg-ai/10 transition-all cursor-pointer shrink-0"
              >
                <Brain className="h-3.5 w-3.5 text-ai" />
                <span>Brain</span>
                {brainMemories.length > 0 && (
                  <span className="bg-ai/20 text-ai text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold">
                    {brainMemories.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => {
                  setShowSavedModal(true);
                  refreshSavedChatsFromServer(false);
                }}
                title="View your saved coaching conversations from database"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-surface border border-border-solid text-soft hover:text-clean hover:border-border transition-all cursor-pointer shrink-0"
              >
                <History className="h-3.5 w-3.5 text-muted" />
                <span>Saved</span>
                {savedSessions.length > 0 && (
                  <span className="bg-ai/20 text-ai text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold">
                    {savedSessions.length}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active Session / Browser Draft Breadcrumb Bar */}
      {activeTab === "chat" && (currentChatId || hasUserMessages) && (
        <div className="flex items-center justify-between px-2 py-0.5 text-xs text-muted font-medium bg-transparent animate-in fade-in">
          <div className="flex items-center gap-1.5 sm:gap-2 truncate min-w-0">
            <Bookmark className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-ai shrink-0" />
            {currentChatId ? (
              <>
                <span className="text-dim text-[10px] sm:text-[11px] font-mono hidden xs:inline">Session:</span>
                <span className="text-clean font-semibold truncate max-w-[130px] sm:max-w-md md:max-w-xl text-[11px] sm:text-xs">
                  &ldquo;{currentChatTitle || "Saved Session"}&rdquo;
                </span>
              </>
            ) : (
              <span className="text-soft font-semibold truncate text-[11px] sm:text-xs">
                Local Browser Draft
              </span>
            )}
            <span className="text-[9px] sm:text-[10px] bg-ai/15 text-ai px-1.5 py-0.2 rounded-full font-mono font-bold shrink-0">
              {messages.length} msgs
            </span>
            {currentChatId && !hasUnsavedChanges ? (
              <span className="hidden sm:inline-flex text-[10px] text-profit font-semibold items-center gap-1 bg-profit/10 px-2 py-0.5 rounded-full shrink-0">
                <Check className="h-2.5 w-2.5" /> Synced with DB
              </span>
            ) : (
              <span className="hidden sm:inline-flex text-[10px] text-ai font-semibold items-center gap-1 bg-ai/10 px-2 py-0.5 rounded-full shrink-0">
                ● Cached in browser (click Save for DB)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="text-[10px] sm:text-[11px] text-muted hover:text-accent flex items-center gap-1 hover:underline cursor-pointer shrink-0 ml-1.5 font-medium transition-colors"
            title="Clear current draft and start a fresh chat"
          >
            <Plus className="h-3 w-3" /> <span className="hidden xs:inline">Start New Topic</span><span className="xs:hidden">New</span>
          </button>
        </div>
      )}

      {activeTab === "report" ? (
        <div className="flex-1 overflow-y-auto">
          <ReportCard isPro={isPro} />
        </div>
      ) : (
        <>
          {/* Specialist Desk Agents Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0 scrollbar-none w-full max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setSelectedAgent("auto")}
              disabled={isGenerating}
              title="Auto Desk: Automatically picks the best specialist for your question, chart, or Excel file"
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] sm:text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                selectedAgent === "auto"
                  ? "bg-accent text-white border-accent shadow-xs"
                  : "bg-surface border-border-solid text-soft hover:text-clean hover:border-accent/40"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Auto Desk</span>
            </button>
            {(Object.values(AI_AGENT_PROFILES) as typeof AI_AGENT_PROFILES[keyof typeof AI_AGENT_PROFILES][]).map(
              (ag) => {
                const active = selectedAgent === ag.id;
                return (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => setSelectedAgent(ag.id)}
                    disabled={isGenerating}
                    title={`${ag.name} — ${ag.tagline}`}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-ai text-white border-ai shadow-xs"
                        : "bg-surface border-border-solid text-muted hover:text-clean hover:border-ai/40"
                    }`}
                  >
                    <span>{ag.badgeEmoji}</span>
                    <span>{ag.shortLabel}</span>
                  </button>
                );
              }
            )}
          </div>

          {/* Quick Prompts Bar */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-0.5 shrink-0 scrollbar-none w-full max-w-full min-w-0">
            <button
              type="button"
              onClick={() => dataFileInputRef.current?.click()}
              disabled={isGenerating || isParsingFile}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-profit/15 hover:bg-profit/25 border border-profit/35 text-[10px] sm:text-[11px] font-bold text-profit transition-all cursor-pointer whitespace-nowrap shrink-0"
              title="Upload Excel (.xlsx, .xls), CSV, JSON, or TXT backtest file for quant analysis"
            >
              <FileSpreadsheet className="h-3 w-3" />
              <span>Upload Excel Backtest</span>
            </button>
            {quickPrompts.map((qp, i) => (
              <button
                key={i}
                onClick={() => handleSend(qp.prompt)}
                disabled={isGenerating}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-card-accent/80 hover:bg-ai/15 hover:border-ai/40 border border-border/40 text-[10px] sm:text-[11px] font-semibold text-soft hover:text-clean transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{qp.label}</span>
              </button>
            ))}
          </div>

          {/* Focused Trade & 3-Phase Psychology Journal Banner */}
          {selectedTrade && (
            <div className="p-2.5 sm:p-3 rounded-xl bg-card border border-ai/25 space-y-2 text-xs shrink-0 shadow-xs animate-in fade-in duration-150">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-clean text-xs sm:text-sm">
                    {selectedTrade.instrument}
                  </span>
                  <span
                    className={`badge text-[10px] font-bold ${
                      selectedTrade.outcome === "WIN"
                        ? "badge-profit"
                        : selectedTrade.outcome === "LOSS"
                        ? "badge-loss"
                        : "badge-neutral"
                    }`}
                  >
                    {selectedTrade.outcome} {selectedTrade.pnl >= 0 ? `+₹${selectedTrade.pnl}` : `-₹${Math.abs(selectedTrade.pnl)}`}
                  </span>
                  <span className="text-[11px] text-muted font-mono">
                    RR {selectedTrade.actualRR || selectedTrade.expectedRR || "N/A"}
                  </span>
                  {selectedTrade.setup && (
                    <span className="text-[11px] text-soft font-mono bg-surface px-1.5 py-0.5 rounded border border-border/40">
                      {selectedTrade.setup}
                    </span>
                  )}
                  {selectedTrade.strategy?.name && (
                    <span className="text-[11px] text-accent font-semibold font-mono bg-accent/10 px-1.5 py-0.5 rounded border border-accent/20">
                      📐 {selectedTrade.strategy.name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    onClick={() =>
                      handleSend(
                        `Cross-check trade ${selectedTrade.instrument} against my Playbook strategies. Auto-detect which strategy this trade matches, verify if I followed all entry rules and target RR, and diagnose any deviation.`
                      )
                    }
                    disabled={isGenerating}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 text-[10px] font-bold transition-all cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Auto-Detect Strategy</span>
                  </button>
                  <button
                    onClick={() =>
                      handleSend(
                        `Audit my 3-phase psychology journal for trade ${selectedTrade.instrument}. Here is my mindset Before, During, and After. Tell me where emotional leakage occurred.`
                      )
                    }
                    disabled={isGenerating}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-ai/15 hover:bg-ai/25 text-ai border border-ai/30 text-[10px] font-bold transition-all cursor-pointer"
                  >
                    <Brain className="h-3 w-3" />
                    <span>Audit Mindset</span>
                  </button>
                  <button
                    onClick={() => setShowPsychologyDetails(!showPsychologyDetails)}
                    className="text-muted hover:text-clean p-1 rounded transition-colors cursor-pointer"
                    title={showPsychologyDetails ? "Hide psychology notes" : "Show psychology notes"}
                  >
                    {showPsychologyDetails ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {showPsychologyDetails && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1 border-t border-border/30">
                  {/* Before Entry */}
                  <div className="p-2 rounded-lg bg-surface/70 border border-border/30 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-accent">
                      <span>🟡 Before Entry</span>
                      {selectedTrade.emotions?.filter((e) => e.stage === "BEFORE").length ? (
                        <span className="text-dim font-normal font-mono">
                          {selectedTrade.emotions
                            .filter((e) => e.stage === "BEFORE")
                            .map((e) => e.emotion)
                            .join(", ")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-soft italic line-clamp-3 leading-relaxed">
                      {selectedTrade.mindsetBefore?.trim()
                        ? `"${selectedTrade.mindsetBefore}"`
                        : "No pre-entry notes recorded"}
                    </p>
                  </div>

                  {/* During Trade */}
                  <div className="p-2 rounded-lg bg-surface/70 border border-border/30 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-ai">
                      <span>🔵 During Trade</span>
                      {selectedTrade.emotions?.filter((e) => e.stage === "DURING").length ? (
                        <span className="text-dim font-normal font-mono">
                          {selectedTrade.emotions
                            .filter((e) => e.stage === "DURING")
                            .map((e) => e.emotion)
                            .join(", ")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-soft italic line-clamp-3 leading-relaxed">
                      {selectedTrade.mindsetDuring?.trim()
                        ? `"${selectedTrade.mindsetDuring}"`
                        : "No during-trade notes recorded"}
                    </p>
                  </div>

                  {/* After Exit */}
                  <div className="p-2 rounded-lg bg-surface/70 border border-border/30 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold text-profit">
                      <span>🟢 After Exit</span>
                      {selectedTrade.emotions?.filter((e) => e.stage === "AFTER").length ? (
                        <span className="text-dim font-normal font-mono">
                          {selectedTrade.emotions
                            .filter((e) => e.stage === "AFTER")
                            .map((e) => e.emotion)
                            .join(", ")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-soft italic line-clamp-3 leading-relaxed">
                      {selectedTrade.mindsetAfter?.trim()
                        ? `"${selectedTrade.mindsetAfter}"`
                        : "No post-exit notes recorded"}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="card flex-1 flex flex-col min-h-0 min-w-0 w-full max-w-full overflow-hidden rounded-xl sm:rounded-2xl border border-border/40 shadow-sm relative">
            <div
              ref={messagesContainerRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-5 space-y-2.5 sm:space-y-4 w-full min-w-0"
            >
              {messages.length >= 25 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-card-accent/60 border border-border/40 text-[11px] sm:text-xs text-muted">
                  <span className="flex items-center gap-1.5 font-medium leading-tight">
                    <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-accent shrink-0" />
                    <span>Full recall active ({messages.length} msgs) · AI remembers message #1 to current.</span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleSaveChat(false)}
                      disabled={isSaveDisabled}
                      className="px-2 py-0.5 rounded-lg bg-surface hover:bg-elevated border border-border text-[10px] sm:text-[11px] font-semibold text-soft hover:text-clean transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {!hasUnsavedChanges && currentChatId ? "Saved" : "Save Progress"}
                    </button>
                    <button
                      type="button"
                      onClick={handleNewChat}
                      className="px-2 py-0.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-accent border border-accent/30 text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      Start Fresh
                    </button>
                  </div>
                </div>
              )}

              {messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            return (
              <div key={idx} className={`flex items-start gap-1.5 sm:gap-3 w-full min-w-0 ${isUser ? "flex-row-reverse" : ""}`}>
                <div
                  className={`h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl flex items-center justify-center text-[10px] sm:text-xs font-bold shrink-0 ${
                    isUser ? "bg-accent text-white" : "bg-ai-muted text-ai border border-ai/30"
                  }`}
                >
                  {isUser ? "You" : <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                </div>

                <div className={`min-w-0 space-y-1.5 sm:space-y-2 max-w-[calc(100%-2.25rem)] sm:max-w-2xl break-words ${isUser ? "items-end text-right" : "flex-1"}`}>
                  {msg.reasoning && (
                    <div className="rounded-xl bg-elevated/70 border border-ai/20 p-2.5 text-left text-xs space-y-1">
                      <button
                        onClick={() => toggleReasoning(idx)}
                        className="flex items-center justify-between w-full text-dim hover:text-soft text-[11px] font-semibold cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5 text-ai">
                          <Brain className="h-3 w-3" /> Coach Chain of Thought
                        </span>
                        {expandedReasoning[idx] ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {expandedReasoning[idx] && (
                        <div className="pt-2 text-[11px] text-muted font-mono leading-relaxed border-t border-border/20 max-h-48 overflow-y-auto">
                          {msg.reasoning}
                        </div>
                      )}
                    </div>
                  )}

                  {isUser && editingMessageIdx === idx ? (
                    <div className="w-full space-y-2 p-3.5 rounded-2xl bg-surface border border-accent/40 shadow-md animate-in fade-in">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-clean flex items-center gap-1.5">
                          <Pencil className="h-3.5 w-3.5 text-accent" /> Edit message & rewind
                        </span>
                        <span className="text-[10px] text-warn font-semibold bg-warn/10 px-2 py-0.5 rounded-full border border-warn/25">
                          ⚠️ Rewind Notice
                        </span>
                      </div>

                      <p className="text-[11px] text-muted leading-relaxed">
                        Editing this message will restart the conversation from this point. Any newer messages below will be removed.
                      </p>

                      <textarea
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSaveEditAndResend(idx);
                          } else if (e.key === "Escape") {
                            handleCancelEdit();
                          }
                        }}
                        rows={3}
                        className="input-field w-full text-xs sm:text-sm py-2 px-3 resize-none font-medium text-clean"
                        autoFocus
                      />

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface hover:bg-elevated border border-border text-soft hover:text-clean transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditAndResend(idx)}
                          disabled={!editingText.trim() || isGenerating}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent hover:bg-accent-hover text-white transition-all cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                        >
                          <Send className="h-3 w-3" />
                          <span>Save & Rewind</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative group min-w-0 max-w-full">
                      <div
                        className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl text-[12px] sm:text-[13px] leading-relaxed text-left break-words overflow-hidden ${
                          isUser
                            ? "bg-accent/15 text-clean border border-accent/30 font-medium whitespace-pre-wrap"
                            : "bg-card-accent text-soft border border-border/40 shadow-sm"
                        }`}
                      >
                        {isUser ? (
                          <div>
                            {msg.imageUrl && (
                              <div className="mb-2">
                                <img
                                  src={msg.imageUrl}
                                  alt="Chart Screenshot"
                                  onClick={() => setPreviewModalUrl(msg.imageUrl!)}
                                  className="max-h-48 sm:max-h-56 rounded-lg sm:rounded-xl border border-accent/40 object-cover cursor-pointer hover:opacity-90 hover:scale-[1.01] transition-all shadow-xs"
                                />
                                <span className="text-[9px] sm:text-[10px] text-accent/80 font-mono block mt-1">
                                  🔍 Tap screenshot to enlarge
                                </span>
                              </div>
                            )}
                            {msg.fileAttachment && (
                              <button
                                type="button"
                                onClick={() => setPreviewFileModal(msg.fileAttachment!)}
                                className="mb-2 w-full text-left p-2.5 rounded-xl bg-surface/80 hover:bg-surface border border-profit/35 transition-all cursor-pointer flex items-center justify-between gap-2.5 shadow-xs"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="h-8 w-8 rounded-lg bg-profit/15 text-profit flex items-center justify-center shrink-0">
                                    <FileSpreadsheet className="h-4 w-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-bold text-clean truncate">
                                      {msg.fileAttachment.name}
                                    </div>
                                    <div className="text-[9px] text-muted font-mono truncate">
                                      {msg.fileAttachment.rowCount.toLocaleString()} rows ·{" "}
                                      {msg.fileAttachment.sheetCount} sheet
                                      {msg.fileAttachment.sheetCount === 1 ? "" : "s"}
                                      {msg.fileAttachment.quickStats
                                        ? ` · WR ${msg.fileAttachment.quickStats.winRate}% · PF ${msg.fileAttachment.quickStats.profitFactor}`
                                        : ""}
                                    </div>
                                  </div>
                                </div>
                                <span className="text-[9px] text-profit font-mono font-bold shrink-0">
                                  View →
                                </span>
                              </button>
                            )}
                            <div>{msg.content}</div>
                          </div>
                        ) : (
                          <FormattedMessage
                            content={msg.content}
                            isTyping={msg.isTyping}
                            sessionScreenshots={sessionScreenshots}
                          />
                        )}
                      </div>

                      {/* Edit & Copy Action Pills for user message */}
                      {isUser && !isGenerating && (
                        <div className="absolute -bottom-2.5 right-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-1 bg-surface border border-border-solid rounded-lg p-0.5 shadow-sm">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(idx, msg.content)}
                            title="Edit this message and rewind conversation from here"
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted hover:text-accent hover:bg-accent/10 flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.content, idx)}
                            title="Copy message text"
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-muted hover:text-clean hover:bg-elevated flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            {copiedMessageIdx === idx ? (
                              <>
                                <Check className="h-3 w-3 text-profit" />
                                <span className="text-profit">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`flex items-center flex-wrap gap-1.5 sm:gap-2 text-[10px] text-dim px-1 ${isUser ? "justify-end" : "justify-start"}`}>
                    <span>{msg.timestamp}</span>
                    {!isUser && msg.agentName && (
                      <span className="font-semibold bg-accent/10 border border-accent/25 px-1.5 py-0.5 rounded text-[9px] text-accent">
                        {msg.agentName}
                      </span>
                    )}
                    {msg.modelUsed && (
                      <span className="font-mono bg-elevated px-1.5 py-0.5 rounded text-[9px] text-ai">
                        {msg.modelUsed}
                      </span>
                    )}
                    {!isUser && !msg.isTyping && (
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.content, idx)}
                        title="Copy AI response"
                        className="hover:text-clean hover:bg-surface px-1 py-0.5 rounded transition-colors cursor-pointer flex items-center gap-1"
                      >
                        {copiedMessageIdx === idx ? (
                          <>
                            <Check className="h-2.5 w-2.5 text-profit" />
                            <span className="text-profit text-[9px]">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-2.5 w-2.5" />
                            <span className="text-[9px]">Copy</span>
                          </>
                        )}
                      </button>
                    )}
                    {!isUser && !msg.isTyping && msg.capturedMemories && msg.capturedMemories.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          loadBrainMemories();
                          setShowBrainModal(true);
                        }}
                        title="Auto-remembered into AI Second Brain across all future chats"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-ai/10 border border-ai/25 text-ai text-[9px] font-semibold hover:bg-ai/20 transition-colors cursor-pointer"
                      >
                        <Brain className="h-2.5 w-2.5" />
                        <span>Remembered: {msg.capturedMemories[0].slice(0, 28)}{msg.capturedMemories[0].length > 28 ? "..." : ""}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-xl bg-ai-muted text-ai flex items-center justify-center shrink-0 animate-pulse border border-ai/20">
                {aiStage.icon === "db" && <Database className="h-4 w-4 text-ai" />}
                {aiStage.icon === "sparkles" && <Sparkles className="h-4 w-4 text-ai" />}
                {aiStage.icon === "brain" && <Brain className="h-4 w-4 text-ai" />}
                {aiStage.icon === "bot" && <Bot className="h-4 w-4 text-ai" />}
              </div>
              <div className="p-3 sm:p-3.5 rounded-2xl bg-card-accent border border-border/40 text-xs text-soft flex items-center gap-2.5 shadow-xs">
                <div className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ai opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-ai" />
                </div>
                <span className="font-medium text-clean transition-all duration-300">
                  {aiStage.text}
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div
          onPaste={handlePaste}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropFile}
          className="p-2 sm:p-4 bg-card border-t border-border/30 space-y-1.5 sm:space-y-2 shrink-0 relative"
        >
          {/* Centered Floating Stop Button (Always visible and positioned above the input box) */}
          {isGenerating && (
            <div className="absolute -top-10 sm:-top-11 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
              <button
                type="button"
                onClick={handleStop}
                className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full bg-surface border-2 border-loss/70 text-loss shadow-2xl text-[11px] sm:text-xs font-bold hover:bg-loss/15 active:scale-95 transition-all cursor-pointer group"
              >
                <Square className="h-3 w-3 sm:h-3.5 sm:w-3.5 fill-current text-loss group-hover:scale-110 transition-transform" />
                <span>Stop generating</span>
              </button>
            </div>
          )}

          {/* Floating Jump to Latest Button (Positioned on the right above the input box) */}
          {isUserScrolledUp && (
            <div className="absolute -top-9 sm:-top-11 right-2 sm:right-6 z-30 pointer-events-auto">
              <button
                type="button"
                onClick={() => {
                  isUserScrolledUpRef.current = false;
                  setIsUserScrolledUp(false);
                  messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-surface/95 backdrop-blur-md border border-border/80 shadow-lg text-[10px] sm:text-xs font-semibold text-soft hover:text-clean hover:border-accent hover:shadow-accent/20 transition-all cursor-pointer animate-in fade-in slide-in-from-bottom-2"
              >
                <ArrowDown className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-accent animate-bounce" />
                <span>{isGenerating ? "Generating..." : "Jump to latest"}</span>
              </button>
            </div>
          )}

          {/* Attached Image / Screenshot Preview Card */}
          {attachedImage && (
            <div className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-ai/10 border border-ai/30 text-xs text-ai animate-in fade-in slide-in-from-bottom-2 shadow-xs">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <img
                  src={attachedImage.url}
                  alt="Pasted screenshot"
                  onClick={() => setPreviewModalUrl(attachedImage.url)}
                  className="h-9 w-11 sm:h-10 sm:w-12 rounded-lg object-cover border border-ai/40 shrink-0 cursor-pointer hover:scale-105 transition-transform"
                />
                <div className="truncate">
                  <div className="font-semibold text-clean flex items-center gap-1 text-[11px] sm:text-xs">
                    <ImageIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-ai" />
                    <span className="truncate">{attachedImage.name || "Chart Screenshot"}</span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-dim font-mono">
                    Multimodal Vision Active • AI Coach ready
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="h-6 w-6 sm:h-7 sm:w-7 rounded-lg hover:bg-loss/15 text-muted hover:text-loss flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-1.5"
                title="Remove attached screenshot"
              >
                <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          )}

          {chartUrl && !attachedImage && (
            <div className="flex items-center justify-between p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-ai/10 border border-ai/20 text-xs text-ai">
              <span className="flex items-center gap-1.5 truncate text-[11px] sm:text-xs">
                <ImageIcon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Trade Chart: {chartUrl.slice(0, 35)}...</span>
              </span>
              <button onClick={() => setChartUrl("")} className="hover:text-loss cursor-pointer p-0.5">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {fileParseError && (
            <div className="flex items-center justify-between p-2 rounded-xl bg-loss/15 border border-loss/30 text-xs text-loss animate-in fade-in">
              <span className="truncate">{fileParseError}</span>
              <button
                type="button"
                onClick={() => setFileParseError("")}
                className="p-0.5 hover:text-clean cursor-pointer shrink-0 ml-2"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {isParsingFile && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-profit/10 border border-profit/30 text-xs text-profit animate-in fade-in">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span className="font-semibold">Parsing spreadsheet &amp; computing quant backtest metrics locally...</span>
            </div>
          )}

          {/* Attached Excel / Backtest File Preview Card */}
          {!isPro && quota && !quota.isUnlimited && quota.isCooldown && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 sm:p-3 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <Clock className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  Daily 3/3 free AI messages used. Next reset in{" "}
                  <strong>
                    {quota.resetAtIso
                      ? formatRemainingDuration(
                          Math.max(0, new Date(quota.resetAtIso).getTime() - nowTick)
                        )
                      : "24h"}
                  </strong>{" "}
                  (provider errors never consume your chats).
                </span>
              </div>
              <Link
                href="/pricing"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] shrink-0 transition-colors"
              >
                <Crown className="h-3.5 w-3.5" />
                Unlock Unlimited (₹99/mo)
              </Link>
            </div>
          )}

          {attachedFile && (
            <div className="flex items-center justify-between p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-profit/10 border border-profit/35 text-xs animate-in fade-in slide-in-from-bottom-2 shadow-xs">
              <div
                onClick={() => setPreviewFileModal(attachedFile)}
                className="flex items-center gap-2 sm:gap-3 min-w-0 cursor-pointer flex-1"
              >
                <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-profit/20 text-profit flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-clean flex items-center gap-1.5 text-[11px] sm:text-xs">
                    <span className="truncate">{attachedFile.name}</span>
                    <span className="badge badge-profit text-[9px] font-mono shrink-0">
                      {attachedFile.rowCount.toLocaleString()} rows
                    </span>
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-dim font-mono truncate">
                    {attachedFile.quickStats
                      ? `Quant Ready • WR ${attachedFile.quickStats.winRate}% • PF ${attachedFile.quickStats.profitFactor} • Net ${attachedFile.quickStats.netPnL >= 0 ? "+" : ""}${attachedFile.quickStats.netPnL} • MaxDD -${attachedFile.quickStats.maxDrawdown}`
                      : `${attachedFile.fileType.toUpperCase()} • ${attachedFile.sheetCount} sheet(s) • Click to inspect`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="h-6 w-6 sm:h-7 sm:w-7 rounded-lg hover:bg-loss/15 text-muted hover:text-loss flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-1.5"
                title="Remove attached file"
              >
                <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 sm:gap-2 min-w-0 w-full">
            {/* Screenshot Upload / File Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach Chart Screenshot"
              className={`h-9 w-9 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                attachedImage
                  ? "bg-ai/15 border-ai text-ai shadow-xs"
                  : "bg-surface border-border-solid text-muted hover:text-ai hover:border-ai/40"
              }`}
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={handleFileSelect}
            />

            {/* Excel / CSV / Any Data File Attachment Button */}
            <button
              type="button"
              onClick={() => dataFileInputRef.current?.click()}
              disabled={isParsingFile || isGenerating}
              title="Upload Excel (.xlsx, .xls), CSV, JSON, or TXT Backtest File"
              className={`h-9 w-9 sm:h-10 sm:w-10 rounded-lg sm:rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                attachedFile
                  ? "bg-profit/15 border-profit text-profit shadow-xs"
                  : "bg-surface border-border-solid text-muted hover:text-profit hover:border-profit/40"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
            </button>
            <input
              type="file"
              ref={dataFileInputRef}
              accept=".xlsx,.xls,.xlsm,.ods,.csv,.tsv,.json,.txt,.md,.log"
              className="hidden"
              onChange={handleDataFileSelect}
            />

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !isGenerating && handleSend()}
              placeholder={
                isGenerating
                  ? "AI Coach is generating..."
                  : attachedFile
                  ? `Ask anything about ${attachedFile.name}, or hit Send for full Quant Audit...`
                  : attachedImage
                  ? "Analyze this chart..."
                  : "Ask Coach, paste chart, or drop Excel/CSV..."
              }
              className="input-field flex-1 min-w-0 text-xs sm:text-sm py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-lg sm:rounded-xl"
              disabled={isGenerating}
            />

            {isGenerating ? (
              <button
                type="button"
                onClick={handleStop}
                title="Stop generating response"
                className="h-9 px-3 sm:h-10 sm:px-4 rounded-lg sm:rounded-xl bg-loss text-white font-bold flex items-center justify-center gap-1.5 text-xs cursor-pointer shadow-md hover:bg-loss/90 active:scale-95 transition-all shrink-0 animate-pulse"
              >
                <Square className="h-3 w-3 sm:h-3.5 sm:w-3.5 fill-current" />
                <span className="text-[11px] sm:text-xs">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={(!input.trim() && !attachedImage && !attachedFile) || isParsingFile}
                className="btn-primary rounded-lg! sm:rounded-xl! px-3! py-2! sm:px-4! sm:py-2.5! cursor-pointer disabled:opacity-50 shrink-0 h-9 sm:h-10 flex items-center justify-center"
              >
                <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
      </>
      )}

      {/* Pre-Computed Excel / File Quant Inspector Modal */}
      {previewFileModal && (
        <div
          onClick={() => setPreviewFileModal(null)}
          className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/65 dark:bg-black/80 backdrop-blur-md animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card w-full max-w-2xl rounded-2xl border border-border shadow-2xl flex flex-col max-h-[85vh] overflow-hidden bg-card"
          >
            <div className="p-4 border-b border-border/40 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-profit/15 text-profit flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-4.5 w-4.5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-clean truncate">{previewFileModal.name}</h3>
                  <p className="text-[11px] text-muted font-mono">
                    {previewFileModal.rowCount.toLocaleString()} rows · {previewFileModal.sheetCount} sheet(s) ·{" "}
                    {(previewFileModal.sizeBytes / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFileModal(null)}
                className="h-8 w-8 rounded-xl bg-surface hover:bg-elevated text-muted hover:text-clean flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {previewFileModal.quickStats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-surface border border-border/40 text-center">
                    <span className="text-[10px] text-dim block">Trades</span>
                    <span className="text-sm font-bold font-mono text-clean">
                      {previewFileModal.quickStats.totalTrades}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/40 text-center">
                    <span className="text-[10px] text-dim block">Win Rate</span>
                    <span className="text-sm font-bold font-mono text-profit">
                      {previewFileModal.quickStats.winRate}%
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/40 text-center">
                    <span className="text-[10px] text-dim block">Profit Factor</span>
                    <span className="text-sm font-bold font-mono text-accent">
                      {previewFileModal.quickStats.profitFactor}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/40 text-center">
                    <span className="text-[10px] text-dim block">Max Drawdown</span>
                    <span className="text-sm font-bold font-mono text-loss">
                      -{previewFileModal.quickStats.maxDrawdown}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-dim">
                  Pre-Computed Quant Digest Sent to AI
                </span>
                <pre className="p-3 rounded-xl bg-surface border border-border/40 text-[11px] font-mono text-soft whitespace-pre-wrap overflow-x-auto leading-relaxed">
                  {previewFileModal.digestText}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Chart Screenshot Lightbox Modal */}
      {previewModalUrl && (
        <div
          onClick={() => setPreviewModalUrl(null)}
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/75 dark:bg-black/85 backdrop-blur-md animate-in fade-in duration-150 cursor-zoom-out"
        >
          <div className="relative max-w-5xl max-h-[90vh] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <img
              src={previewModalUrl}
              alt="Full Chart Inspection"
              className="max-h-[82vh] max-w-full rounded-2xl border border-border shadow-2xl object-contain bg-black/40"
            />
            <button
              onClick={() => setPreviewModalUrl(null)}
              className="absolute -top-3 -right-3 h-9 w-9 rounded-full bg-surface border border-border text-clean hover:bg-elevated flex items-center justify-center shadow-xl cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="text-center text-xs text-muted font-mono mt-2">
              Chart Screenshot • Click anywhere outside to close
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast Notification when chat is saved or updated */}
      {saveSuccessNotice.show && (
        <div className="fixed top-20 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-profit text-white font-semibold text-xs shadow-xl animate-in fade-in slide-in-from-top-2">
          <Check className="h-4 w-4" />
          <span>{saveSuccessNotice.text}</span>
        </div>
      )}

      {/* Saved Coaching Sessions Modal */}
      {showSavedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="card w-full max-w-lg rounded-2xl border border-border shadow-2xl flex flex-col max-h-[85vh] overflow-hidden bg-card">
            {/* Modal Header */}
            <div className="p-4 border-b border-border/40 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-ai-muted text-ai flex items-center justify-center font-bold">
                  <Bookmark className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-clean flex items-center gap-2">
                    Saved Coaching Sessions
                    <span className="badge badge-ai text-[10px]">{savedSessions.length}</span>
                  </h3>
                  <p className="text-[11px] text-muted">Saved to database & available across all sessions</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => refreshSavedChatsFromServer(true)}
                  disabled={isSyncingChats}
                  title="Sync latest chats from database"
                  className="h-8 px-2.5 rounded-xl bg-surface hover:bg-elevated border border-border-solid text-xs font-semibold text-soft hover:text-ai flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-ai ${isSyncingChats ? "animate-spin" : ""}`} />
                  <span className="hidden xs:inline">{isSyncingChats ? "Syncing..." : "Sync"}</span>
                </button>
                <button
                  onClick={() => setShowSavedModal(false)}
                  className="h-8 w-8 rounded-xl bg-surface hover:bg-elevated text-muted hover:text-clean flex items-center justify-center cursor-pointer transition-all"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sessions List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {savedSessions.length === 0 ? (
                <div className="text-center py-10 space-y-3">
                  <div className="h-12 w-12 rounded-2xl bg-surface mx-auto flex items-center justify-center text-muted border border-border/40">
                    <Bookmark className="h-6 w-6 text-dim" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-clean">No saved sessions yet</p>
                    <p className="text-xs text-muted max-w-xs mx-auto">
                      Click the <span className="text-ai font-semibold">&quot;Save Chat&quot;</span> button in the toolbar anytime to bookmark important trading psychology audits.
                    </p>
                  </div>
                </div>
              ) : (
                savedSessions.map((session) => (
                  <div
                    key={session.id}
                    onClick={() => handleLoadSession(session)}
                    className="p-3.5 rounded-xl border border-border/40 hover:border-ai/40 bg-surface/60 hover:bg-surface transition-all cursor-pointer group space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-clean group-hover:text-ai transition-colors line-clamp-2">
                        {session.title}
                      </h4>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={(e) => handleExportSession(session, e)}
                          title="Download Markdown"
                          className="h-7 w-7 rounded-lg hover:bg-elevated text-muted hover:text-clean flex items-center justify-center transition-all cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => handleDeleteSession(session.id, e)}
                          title="Delete saved session"
                          className="h-7 w-7 rounded-lg hover:bg-loss/15 text-muted hover:text-loss flex items-center justify-center transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-muted font-mono pt-1 border-t border-border/20">
                      <span>
                        {new Date(session.createdAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="bg-elevated px-2 py-0.5 rounded text-soft">
                        {session.messageCount} messages
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-surface/40 border-t border-border/30 flex items-center justify-between shrink-0">
              <button
                onClick={() => {
                  setShowSavedModal(false);
                  handleNewChat();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-accent text-white shadow-xs cursor-pointer hover:opacity-90 transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Start New Chat</span>
              </button>
              <button
                onClick={() => setShowSavedModal(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-clean cursor-pointer transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Second Brain (Cross-Chat Persistent Memory) Modal */}
      {showBrainModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="card w-full max-w-2xl rounded-2xl border border-ai/30 shadow-2xl flex flex-col max-h-[86vh] overflow-hidden bg-card">
            {/* Modal Header */}
            <div className="p-4 border-b border-border/40 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-ai-muted text-ai flex items-center justify-center font-bold shrink-0">
                  <Brain className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-clean flex items-center gap-2">
                    AI Second Brain
                    <span className="badge badge-ai text-[10px] font-mono">
                      {brainMemories.length} Memories
                    </span>
                  </h3>
                  <p className="text-[11px] text-muted truncate">
                    Auto-captures backtests, strategy discoveries &amp; psychology patterns across all chats
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBrainModal(false)}
                className="h-8 w-8 rounded-xl bg-surface hover:bg-elevated text-muted hover:text-clean flex items-center justify-center cursor-pointer transition-all shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Action Toolbar */}
            <div className="px-4 py-2.5 bg-surface/50 border-b border-border/30 flex items-center justify-between gap-2 flex-wrap shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncPastChatsToBrain}
                  disabled={isSyncingBrain}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-surface hover:bg-elevated border border-border-solid text-soft hover:text-clean transition-all cursor-pointer disabled:opacity-50"
                  title="Scan all saved DB chats & backtests and add missing key points into AI Brain"
                >
                  <RefreshCw className={`h-3 w-3 text-ai ${isSyncingBrain ? "animate-spin" : ""}`} />
                  <span>{isSyncingBrain ? "Indexing DB Chats..." : "Sync Past DB Chats"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddBrainForm(!showAddBrainForm)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-ai/15 hover:bg-ai/25 text-ai border border-ai/30 transition-all cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Rule / Note</span>
                </button>
              </div>
              <span className="text-[10px] text-dim font-mono">
                Pinned memories always stay prioritized
              </span>
            </div>

            {/* Quick Add Form */}
            {showAddBrainForm && (
              <div className="p-4 bg-surface/60 border-b border-border/30 space-y-2.5 shrink-0">
                <div className="flex items-center gap-2">
                  <select
                    value={newBrainType}
                    onChange={(e) => setNewBrainType(e.target.value)}
                    className="input-field text-xs py-1.5 w-36 font-semibold"
                  >
                    <option value="STRATEGY_RULE">Strategy Rule</option>
                    <option value="BACKTEST">Backtest Fact</option>
                    <option value="PSYCHOLOGY">Psychology Pattern</option>
                    <option value="MILESTONE">Milestone / Goal</option>
                  </select>
                  <input
                    value={newBrainTitle}
                    onChange={(e) => setNewBrainTitle(e.target.value)}
                    placeholder="Short title (e.g. Nifty 9:15 OB Backtest Rule)"
                    className="input-field flex-1 text-xs py-1.5"
                  />
                </div>
                <textarea
                  value={newBrainContent}
                  onChange={(e) => setNewBrainContent(e.target.value)}
                  placeholder="Write the exact takeaway, metrics, or rule you want AI to remember in every future chat..."
                  rows={2}
                  className="input-field w-full text-xs py-1.5 resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddBrainForm(false)}
                    className="px-3 py-1 rounded-lg text-xs text-muted hover:text-clean cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddManualBrainMemory}
                    disabled={!newBrainTitle.trim() || !newBrainContent.trim() || isBrainLoading}
                    className="btn-primary px-3.5 py-1 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Save to Brain
                  </button>
                </div>
              </div>
            )}

            {/* Memories List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {isBrainLoading && brainMemories.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-ai" />
                  <span>Loading AI Second Brain...</span>
                </div>
              ) : brainMemories.length === 0 ? (
                <div className="text-center py-10 space-y-3">
                  <div className="h-12 w-12 rounded-2xl bg-surface mx-auto flex items-center justify-center text-ai border border-border/40">
                    <Brain className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-clean">AI Brain is Ready to Learn</p>
                    <p className="text-[11px] text-muted max-w-sm mx-auto leading-relaxed">
                      Every backtest you upload, key insight you uncover, or rule you refine is automatically saved here so any new chat remembers it. Click &ldquo;Sync Past DB Chats&rdquo; to import earlier saved sessions!
                    </p>
                  </div>
                </div>
              ) : (
                brainMemories.map((mem) => (
                  <div
                    key={mem.id}
                    className={`p-3 rounded-xl border transition-all space-y-1.5 ${
                      mem.isPinned
                        ? "bg-ai/10 border-ai/35 shadow-xs"
                        : "bg-surface/60 border-border/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded uppercase ${
                              mem.type === "BACKTEST"
                                ? "bg-profit/15 text-profit"
                                : mem.type === "PSYCHOLOGY"
                                ? "bg-warn/15 text-warn"
                                : mem.type === "STRATEGY_RULE"
                                ? "bg-accent/15 text-accent"
                                : "bg-ai/15 text-ai"
                            }`}
                          >
                            {mem.type.replace("_", " ")}
                          </span>
                          <span className="text-xs font-bold text-clean truncate">
                            {mem.title}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePinBrain(mem.id, mem.isPinned)}
                          title={mem.isPinned ? "Unpin memory" : "Pin memory (always keep prioritized)"}
                          className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                            mem.isPinned
                              ? "bg-ai/20 text-ai"
                              : "hover:bg-elevated text-muted hover:text-clean"
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBrainMemory(mem.id)}
                          title="Forget / Delete this memory"
                          className="h-7 w-7 rounded-lg hover:bg-loss/15 text-muted hover:text-loss flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-soft leading-relaxed whitespace-pre-wrap">
                      {mem.content}
                    </p>
                    <div className="text-[9px] text-dim font-mono flex items-center justify-between pt-0.5">
                      <span>
                        Updated{" "}
                        {new Date(mem.updatedAt).toLocaleDateString([], {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                      {mem.isPinned && <span className="text-ai font-semibold">★ Pinned in Core Memory</span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
