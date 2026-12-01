import { loadLibrary, readLocalLibrary, resetLibraryCache, saveLibrary, titleFromMessages } from "@/lib/chat/storage";
import { normalizeManualTitle, normalizeSummaryTitle } from "@/lib/chat/title";
import type { ChatMessage, StoredChat } from "@/lib/chat/types";
import { migrateLocalStorage } from "@/lib/storage/migrate";

export type SessionSnapshot = {
  activeId: string;
  chats: StoredChat[];
  hydrated: boolean;
  storageError: boolean;
};

const SERVER_SNAPSHOT: SessionSnapshot = {
  activeId: "",
  chats: [],
  hydrated: false,
  storageError: false,
};

let snapshot: SessionSnapshot = SERVER_SNAPSHOT;
let saveTimer = 0;
let listening = false;
let hydrateStarted = false;
let generation = 0;
let tail: Promise<void> = Promise.resolve();
let dirty = false;
const listeners = new Set<() => void>();

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSessionSnapshot(): SessionSnapshot {
  return typeof window === "undefined" ? SERVER_SNAPSHOT : snapshot;
}

export function openStoredSession() {
  if (typeof window === "undefined" || hydrateStarted) return;
  hydrateStarted = true;
  const generationAtStart = generation;
  void hydrate(generationAtStart);
}

export function resetStoredSession() {
  generation += 1;
  if (typeof window !== "undefined") window.clearTimeout(saveTimer);
  saveTimer = 0;
  dirty = false;
  hydrateStarted = false;
  snapshot = { activeId: "", chats: [], hydrated: false, storageError: false };
  resetLibraryCache();
  emit();
}

export function getServerSessionSnapshot(): SessionSnapshot {
  return SERVER_SNAPSHOT;
}

export function setChatMessages(
  chatId: string,
  updater: ChatMessage[] | ((current: ChatMessage[]) => ChatMessage[]),
) {
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  let found = false;
  const chats = current.chats.map((chat) => {
    if (chat.id !== chatId) return chat;
    found = true;
    const messages = typeof updater === "function" ? updater(chat.messages) : updater;
    return withMessages(chat, messages);
  });
  if (!found) return;
  snapshot = { ...current, chats: sortChats(chats), hydrated: true };
  emit();
  scheduleSave();
}

export function setChatTitle(chatId: string, title: string) {
  writeChatTitle(chatId, normalizeSummaryTitle(title));
}

export function renameStoredChat(chatId: string, title: string) {
  writeChatTitle(chatId, normalizeManualTitle(title));
}

function writeChatTitle(chatId: string, title: string) {
  if (!title) return;
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  let found = false;
  const chats = current.chats.map((chat) => {
    if (chat.id !== chatId) return chat;
    found = true;
    return { ...chat, title, summarized: true };
  });
  if (!found) return;
  snapshot = { ...current, chats };
  emit();
  flushSessionSave();
}

export function createStoredChat() {
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  const active = current.chats.find((chat) => chat.id === current.activeId);
  if (active && active.messages.length === 0) return;
  const chat = createEmptyChat();
  snapshot = {
    ...current,
    activeId: chat.id,
    chats: sortChats([chat, ...current.chats]),
    hydrated: true,
  };
  emit();
  flushSessionSave();
}

export function selectStoredChat(chatId: string) {
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  if (current.activeId === chatId || !current.chats.some((chat) => chat.id === chatId)) return;
  snapshot = { ...current, activeId: chatId };
  emit();
  flushSessionSave();
}

export function deleteStoredChat(chatId: string) {
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  const chats = current.chats.filter((chat) => chat.id !== chatId);
  const activeId = current.activeId === chatId ? (chats[0]?.id ?? "") : current.activeId;
  snapshot = { ...current, activeId, chats };
  emit();
  flushSessionSave();
}

export function cancelStreamingMessages() {
  const current = getSessionSnapshot();
  if (!current.hydrated) return;
  let changed = false;
  const chats = current.chats.map((chat) => {
    let chatChanged = false;
    const messages = chat.messages.flatMap((message) => {
      if (message.status !== "streaming") return [message];
      chatChanged = true;
      if (!message.content.trim()) return [];
      return [{ ...message, status: "cancelled" as const }];
    });
    if (!chatChanged) return chat;
    changed = true;
    return withMessages(chat, messages);
  });
  if (!changed) return;
  snapshot = { ...current, chats: sortChats(chats) };
  emit();
  flushSessionSave();
}

export function flushSessionSave() {
  if (typeof window === "undefined") return;
  window.clearTimeout(saveTimer);
  saveTimer = 0;
  if (!snapshot.hydrated) return;
  dirty = true;
  const generationAtSave = generation;
  tail = tail
    .then(async () => {
      if (generationAtSave !== generation || !dirty || !snapshot.hydrated) return;
      dirty = false;
      const pending = { activeId: snapshot.activeId, chats: snapshot.chats };
      const saved = await saveLibrary(pending);
      if (generationAtSave !== generation || dirty || snapshot.storageError === !saved) return;
      snapshot = { ...snapshot, storageError: !saved };
      emit();
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

async function hydrate(generationAtStart: number) {
  try {
    await hydrateFromStore(generationAtStart);
  } catch {
    if (generationAtStart !== generation) return;
    snapshot = { activeId: "", chats: [], hydrated: true, storageError: true };
    emit();
  }
}

async function hydrateFromStore(generationAtStart: number) {
  const migrated = await migrateLocalStorage();
  if (generationAtStart !== generation) return;
  if (!migrated) {
    const local = readLocalLibrary();
    snapshot = local
      ? { ...local, hydrated: true, storageError: true }
      : { activeId: "", chats: [], hydrated: true, storageError: true };
    emit();
    return;
  }
  const result = await loadLibrary();
  if (generationAtStart !== generation) return;
  if (result.error || !result.library) {
    snapshot = { activeId: "", chats: [], hydrated: true, storageError: true };
    emit();
    return;
  }
  if (result.library.chats.length === 0) {
    const chat = createEmptyChat();
    snapshot = { activeId: chat.id, chats: [chat], hydrated: true, storageError: false };
    emit();
    flushSessionSave();
    return;
  }
  snapshot = { ...result.library, hydrated: true, storageError: false };
  emit();
}

function withMessages(chat: StoredChat, messages: ChatMessage[]): StoredChat {
  return {
    ...chat,
    messages,
    title: chat.summarized ? chat.title : titleFromMessages(messages),
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyChat(): StoredChat {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title: "새 채팅",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function sortChats(chats: StoredChat[]): StoredChat[] {
  return chats.slice().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

function scheduleSave() {
  if (typeof window === "undefined") return;
  ensureListening();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(flushSessionSave, 200);
}

function ensureListening() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pagehide", flushSessionSave);
}

function emit() {
  for (const listener of listeners) listener();
}
