import type { SupabaseClient } from "@supabase/supabase-js";
import { redactImages } from "@/lib/inspector/images";
import { getSupabase } from "@/lib/supabase/client";
import type { ChatMessage, ChatRole, ChatStatus, ChatToolCall, StoredChat, StoredLibrary } from "@/lib/chat/types";
import { titleFromQuestion } from "@/lib/chat/title";
import { LEGACY_KEY, LIBRARY_KEY } from "@/lib/storage/keys";
import { migrationReady } from "@/lib/storage/migration-state";

const MAX_STORED_MESSAGES = 100;
const MAX_STORED_CHATS = 40;

let replaceMissing = false;

export function resetLibraryCache() {
  replaceMissing = false;
}

export function readLocalLibrary(): StoredLibrary | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    if (raw) return parseLibrary(JSON.parse(raw) as unknown);
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (!legacy) return null;
    return parseLegacy(JSON.parse(legacy) as unknown);
  } catch {
    return null;
  }
}

export async function loadLibrary(): Promise<{ library: StoredLibrary | null; error: boolean }> {
  const supabase = getSupabase();
  if (!supabase) return { library: null, error: true };
  const userId = await currentUserId(supabase);
  if (!userId) return { library: null, error: true };
  const { data: chatData, error: chatError } = await supabase
    .from("chats")
    .select("id, title, summarized, created_at, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_STORED_CHATS);
  if (chatError || !Array.isArray(chatData)) return { library: null, error: true };
  const chats = chatData.flatMap((row) => {
    const chat = parseChatRow(row);
    return chat ? [chat] : [];
  });
  const ids = chats.map((chat) => chat.id);
  const grouped = ids.length === 0 ? new Map<string, ChatMessage[]>() : await loadMessages(supabase, ids);
  if (!grouped) return { library: null, error: true };
  const stored = chats.map((chat) => ({
    ...chat,
    messages: (grouped.get(chat.id) ?? []).slice(-MAX_STORED_MESSAGES),
  }));
  const { data: state, error: stateError } = await supabase
    .from("user_state")
    .select("active_chat_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (stateError) return { library: null, error: true };
  const activeRaw = state && typeof state.active_chat_id === "string" ? state.active_chat_id : "";
  const activeId = stored.some((chat) => chat.id === activeRaw) ? activeRaw : (stored[0]?.id ?? "");
  replaceMissing = true;
  return { library: { activeId, chats: stored }, error: false };
}

export async function saveLibrary(library: StoredLibrary): Promise<boolean> {
  const prepared = prepareLibrary(library);
  if (!migrationReady()) {
    writeLocalLibrary(prepared);
    return false;
  }
  const supabase = getSupabase();
  if (!supabase) return false;
  const userId = await currentUserId(supabase);
  if (!userId) return false;
  if (!(await upsertChats(supabase, prepared.chats, userId))) return false;
  if (replaceMissing && !(await deleteMissingChats(supabase, prepared.chats.map((chat) => chat.id), userId))) {
    return false;
  }
  const { error } = await supabase.from("user_state").upsert({
    user_id: userId,
    active_chat_id: prepared.activeId || null,
  });
  return !error;
}

export async function mergeLibrary(library: StoredLibrary): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const userId = await currentUserId(supabase);
  if (!userId) return false;
  const prepared = prepareLibrary(library);
  if (!(await upsertChats(supabase, prepared.chats, userId))) return false;
  return fillActiveChat(supabase, userId, prepared.activeId);
}

function writeLocalLibrary(library: StoredLibrary): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
    window.localStorage.removeItem(LEGACY_KEY);
    return true;
  } catch {
    return false;
  }
}

function prepareLibrary(library: StoredLibrary): StoredLibrary {
  const chats = library.chats
    .map(toStoredChat)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, MAX_STORED_CHATS);
  const activeId = chats.some((chat) => chat.id === library.activeId) ? library.activeId : (chats[0]?.id ?? "");
  return { activeId, chats };
}

async function currentUserId(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

async function upsertChats(supabase: SupabaseClient, chats: StoredChat[], userId: string): Promise<boolean> {
  if (chats.length === 0) return true;
  const { error } = await supabase.from("chats").upsert(chats.map((chat) => toChatRow(chat, userId)));
  if (error) return false;
  const ids = chats.map((chat) => chat.id);
  const { error: deleteError } = await supabase.from("messages").delete().in("chat_id", ids);
  if (deleteError) return false;
  const rows = toMessageRows(chats, userId);
  if (rows.length === 0) return true;
  const { error: insertError } = await supabase.from("messages").insert(rows);
  return !insertError;
}

async function deleteMissingChats(supabase: SupabaseClient, ids: string[], userId: string): Promise<boolean> {
  const query =
    ids.length === 0
      ? supabase.from("chats").delete().eq("user_id", userId)
      : supabase.from("chats").delete().eq("user_id", userId).not("id", "in", `(${ids.join(",")})`);
  const { error } = await query;
  return !error;
}

async function fillActiveChat(supabase: SupabaseClient, userId: string, activeId: string): Promise<boolean> {
  if (!activeId) return true;
  const { data, error } = await supabase
    .from("user_state")
    .select("active_chat_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;
  if (!data) {
    const { error: insertError } = await supabase
      .from("user_state")
      .insert({ user_id: userId, active_chat_id: activeId });
    return !insertError;
  }
  if (data.active_chat_id) return true;
  const { error: updateError } = await supabase
    .from("user_state")
    .update({ active_chat_id: activeId })
    .eq("user_id", userId);
  return !updateError;
}

async function loadMessages(supabase: SupabaseClient, ids: string[]): Promise<Map<string, ChatMessage[]> | null> {
  const { data, error } = await supabase
    .from("messages")
    .select("id, chat_id, position, role, content, status, error_message, server_name, tool")
    .in("chat_id", ids)
    .order("position", { ascending: true });
  if (error || !Array.isArray(data)) return null;
  const grouped = new Map<string, ChatMessage[]>();
  for (const row of data) {
    const parsed = parseMessageRow(row);
    if (!parsed) continue;
    const list = grouped.get(parsed.chatId) ?? [];
    list.push(parsed.message);
    grouped.set(parsed.chatId, list);
  }
  return grouped;
}

function toChatRow(chat: StoredChat, userId: string) {
  return {
    id: chat.id,
    user_id: userId,
    title: chat.title,
    summarized: chat.summarized === true,
    created_at: chat.createdAt,
    updated_at: chat.updatedAt,
  };
}

function toMessageRows(chats: StoredChat[], userId: string) {
  return chats.flatMap((chat) =>
    chat.messages.map((message, position) => ({
      id: message.id,
      chat_id: chat.id,
      user_id: userId,
      position,
      role: message.role,
      content: message.content,
      status: message.status,
      error_message: message.errorMessage ?? null,
      server_name: message.serverName ?? null,
      tool: message.tool ?? null,
    })),
  );
}

function parseChatRow(value: unknown): StoredChat | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const updatedAt = typeof value.updated_at === "string" ? value.updated_at : new Date().toISOString();
  return {
    id: value.id,
    title: typeof value.title === "string" && value.title.trim() ? value.title : "새 채팅",
    summarized: value.summarized === true,
    createdAt: typeof value.created_at === "string" ? value.created_at : updatedAt,
    updatedAt,
    messages: [],
  };
}

function parseMessageRow(value: unknown): { chatId: string; message: ChatMessage } | null {
  if (!isRecord(value) || typeof value.chat_id !== "string") return null;
  const message = {
    id: value.id,
    role: value.role,
    content: value.content,
    status: value.status,
    ...(typeof value.error_message === "string" ? { errorMessage: value.error_message } : {}),
    ...(typeof value.server_name === "string" ? { serverName: value.server_name } : {}),
    ...(isTool(value.tool) ? { tool: value.tool } : {}),
  };
  if (!isStoredMessage(message)) return null;
  return { chatId: value.chat_id, message: normalizeStoredMessage(message) };
}

export function titleFromMessages(messages: ChatMessage[]): string {
  const first = messages.find((message) => message.role === "user" && message.content.trim());
  if (!first) return "새 채팅";
  return titleFromQuestion(first.content);
}

function toStoredChat(chat: StoredChat): StoredChat {
  const messages = chat.messages
    .map(normalizeStoredMessage)
    .filter((message) => message.content.trim().length > 0 || message.status === "error")
    .slice(-MAX_STORED_MESSAGES)
    .map(toPublicMessage);
  return {
    id: chat.id,
    title: chat.summarized ? chat.title : titleFromMessages(messages),
    summarized: chat.summarized === true,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    messages,
  };
}

function parseLibrary(value: unknown): StoredLibrary | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as { activeId?: unknown; chats?: unknown };
  if (!Array.isArray(record.chats)) return null;
  const chats = record.chats.flatMap((chat) => {
    const parsed = parseChat(chat);
    return parsed ? [parsed] : [];
  });
  const activeId =
    typeof record.activeId === "string" && chats.some((chat) => chat.id === record.activeId)
      ? record.activeId
      : (chats[0]?.id ?? "");
  return { activeId, chats };
}

function parseLegacy(value: unknown): StoredLibrary | null {
  const chat = parseChat(value);
  if (!chat) return null;
  return { activeId: chat.id, chats: [chat] };
}

function parseChat(value: unknown): StoredChat | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as {
    id?: unknown;
    title?: unknown;
    summarized?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    messages?: unknown;
  };
  if (typeof record.id !== "string" || !Array.isArray(record.messages)) return null;
  const updatedAt = typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString();
  const messages = record.messages
    .filter(isStoredMessage)
    .map(normalizeStoredMessage)
    .filter((message) => message.content.trim().length > 0 || message.status === "error")
    .slice(-MAX_STORED_MESSAGES);
  const summarized = record.summarized === true;
  return {
    id: record.id,
    title:
      summarized && typeof record.title === "string" && record.title.trim()
        ? record.title.trim()
        : titleFromMessages(messages),
    summarized,
    createdAt: typeof record.createdAt === "string" ? record.createdAt : updatedAt,
    updatedAt,
    messages,
  };
}

function toPublicMessage(message: ChatMessage): ChatMessage {
  const tool = storedTool(message.tool);
  return {
    id: message.id,
    role: message.role,
    content: message.role === "mcp" ? storedToolContent(message.content) : message.content,
    status: message.status,
    ...(message.errorMessage ? { errorMessage: message.errorMessage } : {}),
    ...(message.serverName ? { serverName: message.serverName } : {}),
    ...(tool ? { tool } : {}),
  };
}

function storedTool(tool: ChatToolCall | undefined): ChatToolCall | undefined {
  if (!tool) return undefined;
  const json = JSON.stringify(tool.arguments);
  if (!json || json.length > 8000) return { ...tool, arguments: {} };
  return tool;
}

function storedToolContent(content: string): string {
  try {
    return JSON.stringify(redactImages(JSON.parse(content) as unknown), null, 2).slice(0, 8000);
  } catch {
    return content.slice(0, 8000);
  }
}

function normalizeStoredMessage(message: ChatMessage): ChatMessage {
  if (message.status !== "streaming") return message;
  return { ...message, status: "cancelled" };
}

function isStoredMessage(value: unknown): value is ChatMessage {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;
  if (typeof message.id !== "string" || !isRole(message.role)) return false;
  if (typeof message.content !== "string" || !isStatus(message.status)) return false;
  if (message.errorMessage !== undefined && typeof message.errorMessage !== "string") return false;
  if (message.serverName !== undefined && typeof message.serverName !== "string") return false;
  if (message.tool !== undefined && !isTool(message.tool)) return false;
  return true;
}

function isTool(value: unknown): value is ChatToolCall {
  if (typeof value !== "object" || value === null) return false;
  const tool = value as { serverName?: unknown; toolName?: unknown; arguments?: unknown };
  return typeof tool.serverName === "string" && typeof tool.toolName === "string" && isRecord(tool.arguments);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRole(value: unknown): value is ChatRole {
  return value === "user" || value === "assistant" || value === "mcp";
}

function isStatus(value: unknown): value is ChatStatus {
  return value === "complete" || value === "streaming" || value === "error" || value === "cancelled";
}
