export const LLM_ERROR_CODE = "llm_unavailable";

export const LLM_ERROR_MESSAGE =
  "응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.";

export type ChatRole = "user" | "assistant" | "mcp";

export type ChatStatus = "complete" | "streaming" | "error" | "cancelled";

export type ChatToolCall = {
  serverName: string;
  toolName: string;
  arguments: Record<string, unknown>;
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string;
  status: ChatStatus;
  errorMessage?: string;
  serverName?: string;
  tool?: ChatToolCall;
};

export type ChatRequestMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; id: string; serverName: string; toolName: string; arguments: Record<string, unknown> }
  | { type: "tool-result"; id: string; content: string; isError: boolean }
  | { type: "done" }
  | { type: "error"; code: string; message: string };

export type ChatServerRef = {
  id: string;
  name: string;
};

export type StoredChat = {
  id: string;
  title: string;
  summarized?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
};

export type StoredLibrary = {
  activeId: string;
  chats: StoredChat[];
};
