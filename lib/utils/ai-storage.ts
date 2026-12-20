export const AI_STORAGE_KEYS = {
  DRAFT_USER_ID: "trading_journal_draft_user_id",
  DRAFT_CHAT: "trading_journal_draft_chat",
  DRAFT_CHAT_ID: "trading_journal_draft_chat_id",
  DRAFT_CHAT_TITLE: "trading_journal_draft_chat_title",
  DRAFT_CHAT_SAVED_COUNT: "trading_journal_draft_chat_saved_count",
  DRAFT_CHAT_UPDATED_AT: "trading_journal_draft_chat_updated_at",
  DRAFT_CHAT_REWIND: "trading_journal_draft_chat_rewind",
  DRAFT_INPUT: "trading_journal_draft_input",
  SAVED_CHATS_META: "trading_journal_saved_chats_meta",
  SAVED_CHATS_LEGACY: "trading_journal_saved_chats",
  TEMP_CHAT: "trading_journal_temp_chat",
  TEMP_CHAT_ID: "trading_journal_temp_chat_id",
  TEMP_CHAT_TITLE: "trading_journal_temp_chat_title",
  TEMP_CHAT_SAVED_COUNT: "trading_journal_temp_chat_saved_count",
} as const;

export function clearCoachDraftStorage() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_ID);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_TITLE);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_SAVED_COUNT);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_UPDATED_AT);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_CHAT_REWIND);
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_INPUT);

    sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT);
    sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT_ID);
    sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT_TITLE);
    sessionStorage.removeItem(AI_STORAGE_KEYS.TEMP_CHAT_SAVED_COUNT);
  } catch {
    // Ignore storage access failures in private browsing
  }
}

export function clearAllCoachStorage() {
  clearCoachDraftStorage();
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(AI_STORAGE_KEYS.DRAFT_USER_ID);
    localStorage.removeItem(AI_STORAGE_KEYS.SAVED_CHATS_META);
    localStorage.removeItem(AI_STORAGE_KEYS.SAVED_CHATS_LEGACY);
    // Clean legacy unscoped personal/guardrail/broker browser caches so accounts stay isolated
    localStorage.removeItem("trading_os_angel_creds");
    localStorage.removeItem("trading_os_dhan_creds");
    localStorage.removeItem("pref_currency");
    localStorage.removeItem("pref_capital");
    localStorage.removeItem("pref_nifty_lot");
    localStorage.removeItem("pref_trader_name");
    localStorage.removeItem("trading_journal_custom_creeds");
    localStorage.removeItem("trading_journal_pinned_creed");
    localStorage.removeItem("discipline_streak");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith("trading_guardrail_")) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access failures
  }
}
