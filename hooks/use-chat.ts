"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { expandPromptHint } from "@/lib/chat/hints";
import { getInspectorMemory } from "@/lib/inspector/storage";
import {
  cancelStreamingMessages,
  createStoredChat,
  deleteStoredChat,
  flushSessionSave,
  getServerSessionSnapshot,
  getSessionSnapshot,
  renameStoredChat,
  selectStoredChat,
  setChatMessages,
  setChatTitle,
  subscribeSession,
} from "@/lib/chat/session";
import { readChatStream } from "@/lib/chat/sse";
import { shouldSummarizeQuestion } from "@/lib/chat/title";
import { LLM_ERROR_MESSAGE, type ChatMessage, type ChatRequestMessage } from "@/lib/chat/types";

function createId(): string {
  return crypto.randomUUID();
}

function toRequest(messages: ChatMessage[]): ChatRequestMessage[] {
  const result: ChatRequestMessage[] = [];
  let notes = "";
  const push = (role: "user" | "assistant", content: string) => {
    const text = content.trim().slice(0, 8000);
    if (!text) return;
    result.push({ role, content: text });
  };
  for (const message of messages) {
    if (message.role === "mcp") {
      notes += formatTool(message);
      continue;
    }
    if (message.role === "assistant") {
      push("assistant", `${notes}${message.content}`);
      notes = "";
      continue;
    }
    if (notes) {
      push("user", notes);
      notes = "";
    }
    if (message.content.trim()) push("user", message.content);
  }
  if (notes) {
    const last = result[result.length - 1];
    if (last?.role === "user") last.content = `${last.content}\n\n${notes}`.trim().slice(0, 8000);
  }
  return result;
}

function formatTool(message: ChatMessage): string {
  const name = message.tool?.toolName ?? "도구";
  const server = message.tool?.serverName || message.serverName || "MCP";
  const args = message.tool ? JSON.stringify(message.tool.arguments).slice(0, 2000) : "";
  const result = message.status === "streaming" ? "" : message.content.slice(0, 2000);
  return `[도구 ${server} / ${name}]\n매개변수: ${args}\n결과: ${result}\n\n`;
}

function connectedServers() {
  return getInspectorMemory()
    .servers.filter((server) => server.status === "connected" || server.status === "connecting")
    .map((server) => ({ id: server.id, name: server.name }));
}

export function useChat() {
  const session = useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSessionSnapshot);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const streamingRef = useRef(false);
  const runRef = useRef(0);
  const titleRequests = useRef(new Set<string>());

  const requestTitle = useCallback((chatId: string, question: string) => {
    if (!shouldSummarizeQuestion(question) || titleRequests.current.has(chatId)) return;
    titleRequests.current.add(chatId);
    void fetch("/api/chat/title", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json()) as { title?: unknown };
        if (typeof payload.title !== "string") return;
        const current = getSessionSnapshot().chats.find((item) => item.id === chatId);
        if (!current || current.summarized) return;
        setChatTitle(chatId, payload.title);
      })
      .catch(() => {
        // The question excerpt stays in the sidebar when the summary request fails.
      });
  }, []);

  useEffect(() => {
    if (!session.hydrated) return;
    for (const chat of session.chats) {
      if (chat.summarized) continue;
      const question = chat.messages.find((message) => message.role === "user" && message.content.trim());
      if (!question) continue;
      requestTitle(chat.id, question.content);
    }
  }, [requestTitle, session.chats, session.hydrated]);

  const patch = useCallback(
    (chatId: string, messageId: string, updater: (message: ChatMessage) => ChatMessage) => {
      setChatMessages(chatId, (current) =>
        current.map((message) => (message.id === messageId ? updater(message) : message)),
      );
    },
    [],
  );

  const abandonStream = useCallback(() => {
    runRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    streamingRef.current = false;
    setStreaming(false);
    cancelStreamingMessages();
  }, []);

  const streamReply = useCallback(
    async (chatId: string, history: ChatMessage[]) => {
      if (streamingRef.current || !chatId) return;
      const run = ++runRef.current;
      streamingRef.current = true;
      let assistantId = createId();
      const assistant: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        status: "streaming",
      };
      setChatMessages(chatId, [...history, assistant]);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;
      const active = () => runRef.current === run;
      let settled = false;

      const markCancelled = () => {
        if (!active()) return;
        settled = true;
        setChatMessages(chatId, (current) =>
          current.flatMap((message) => {
            if (message.status !== "streaming") return [message];
            if (message.role === "mcp") return [{ ...message, status: "cancelled" }];
            if (message.id !== assistantId) return [message];
            if (!message.content.trim()) return [];
            return [{ ...message, status: "cancelled" }];
          }),
        );
        flushSessionSave();
      };

      const settle = (updater: (message: ChatMessage) => ChatMessage) => {
        if (!active() || settled) return;
        settled = true;
        patch(chatId, assistantId, updater);
        flushSessionSave();
      };

      try {
        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream",
          },
          body: JSON.stringify({ messages: toRequest(history), servers: connectedServers() }),
          signal: controller.signal,
        });
        if (!active()) return;

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { message?: unknown } | null;
          const message =
            typeof payload?.message === "string" && payload.message.trim()
              ? payload.message
              : LLM_ERROR_MESSAGE;
          settle((current) => ({ ...current, status: "error", errorMessage: message }));
          return;
        }

        await readChatStream(response, (event) => {
          if (!active() || controller.signal.aborted || settled) return;
          if (event.type === "delta") {
            patch(chatId, assistantId, (current) => ({
              ...current,
              content: current.content + event.text,
            }));
            return;
          }
          if (event.type === "tool") {
            const toolMessage: ChatMessage = {
              id: event.id,
              role: "mcp",
              content: "실행 중",
              status: "streaming",
              serverName: event.serverName,
              tool: {
                serverName: event.serverName,
                toolName: event.toolName,
                arguments: event.arguments,
              },
            };
            const current = getSessionSnapshot().chats.find((item) => item.id === chatId)?.messages ?? [];
            const assistant = current.find((message) => message.id === assistantId);
            if (assistant?.content.trim()) {
              const finishedId = assistantId;
              assistantId = createId();
              const nextId = assistantId;
              setChatMessages(chatId, (messages) => {
                const index = messages.findIndex((message) => message.id === finishedId);
                const next: ChatMessage = {
                  id: nextId,
                  role: "assistant",
                  content: "",
                  status: "streaming",
                };
                if (index < 0) return [...messages, toolMessage, next];
                const finished = { ...messages[index], status: "complete" as const };
                return [...messages.slice(0, index), finished, toolMessage, next, ...messages.slice(index + 1)];
              });
              return;
            }
            setChatMessages(chatId, (messages) => {
              const index = messages.findIndex((message) => message.id === assistantId);
              if (index < 0) return [...messages, toolMessage];
              return [...messages.slice(0, index), toolMessage, ...messages.slice(index)];
            });
            return;
          }
          if (event.type === "tool-result") {
            patch(chatId, event.id, (current) => ({
              ...current,
              content: event.content,
              status: event.isError ? "error" : "complete",
              errorMessage: event.isError ? event.content : undefined,
            }));
            return;
          }
          if (event.type === "error") {
            settle((current) => ({
              ...current,
              status: "error",
              errorMessage: event.message.trim() || LLM_ERROR_MESSAGE,
            }));
            return;
          }
          settle((current) => ({
            ...current,
            status: current.content.trim() ? "complete" : "error",
            errorMessage: current.content.trim() ? undefined : LLM_ERROR_MESSAGE,
          }));
        });

        if (!active()) return;
        if (controller.signal.aborted) {
          markCancelled();
          return;
        }
        settle((current) => ({
          ...current,
          status: current.content.trim() ? "complete" : "error",
          errorMessage: current.content.trim() ? undefined : LLM_ERROR_MESSAGE,
        }));
      } catch {
        if (!active()) return;
        if (controller.signal.aborted) {
          markCancelled();
          return;
        }
        settle((current) => ({
          ...current,
          status: "error",
          errorMessage: current.errorMessage ?? LLM_ERROR_MESSAGE,
        }));
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (active()) {
          streamingRef.current = false;
          setStreaming(false);
        }
      }
    },
    [patch],
  );

  const send = useCallback(
    (rawText: string) => {
      const text = expandPromptHint(rawText).trim();
      const current = getSessionSnapshot();
      const chat = current.chats.find((item) => item.id === current.activeId);
      if (!text || !chat || streamingRef.current) return false;
      const user: ChatMessage = {
        id: createId(),
        role: "user",
        content: text,
        status: "complete",
      };
      const hadUserQuestion = chat.messages.some((message) => message.role === "user" && message.content.trim());
      void streamReply(chat.id, [...chat.messages, user]);
      if (!hadUserQuestion) requestTitle(chat.id, text);
      return true;
    },
    [requestTitle, streamReply],
  );

  const retry = useCallback(
    (assistantId: string) => {
      if (streamingRef.current) return;
      const current = getSessionSnapshot();
      const chat = current.chats.find((item) => item.id === current.activeId);
      if (!chat) return;
      const index = chat.messages.findIndex((message) => message.id === assistantId);
      if (index < 0) return;
      const history = chat.messages.slice(0, index);
      if (!history.some((message) => message.role === "user" && message.content.trim())) return;
      void streamReply(chat.id, history);
    },
    [streamReply],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const createChat = useCallback(() => {
    abandonStream();
    createStoredChat();
  }, [abandonStream]);

  const selectChat = useCallback(
    (chatId: string) => {
      if (chatId === getSessionSnapshot().activeId) return;
      abandonStream();
      selectStoredChat(chatId);
    },
    [abandonStream],
  );

  const renameChat = useCallback((chatId: string, title: string) => {
    renameStoredChat(chatId, title);
  }, []);

  const deleteChat = useCallback(
    (chatId: string) => {
      if (chatId === getSessionSnapshot().activeId) abandonStream();
      deleteStoredChat(chatId);
    },
    [abandonStream],
  );

  const activeChat = session.chats.find((chat) => chat.id === session.activeId);

  return {
    chats: session.chats,
    activeId: session.activeId,
    messages: activeChat?.messages ?? [],
    hydrated: session.hydrated,
    storageError: session.storageError,
    streaming,
    send,
    retry,
    stop,
    createChat,
    selectChat,
    renameChat,
    deleteChat,
  };
}
