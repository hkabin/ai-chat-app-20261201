import type { ChatStreamEvent } from "@/lib/chat/types";

export async function readChatStream(
  response: Response,
  onEvent: (event: ChatStreamEvent) => void,
): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing response body");

  const decoder = new TextDecoder();
  let buffer = "";

  const consume = (block: string) => {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    const event = asEvent(JSON.parse(data) as unknown);
    if (event) onEvent(event);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) consume(block);
  }

  buffer += decoder.decode();
  if (buffer.trim()) consume(buffer);
}

function asEvent(value: unknown): ChatStreamEvent | null {
  if (typeof value !== "object" || value === null || !("type" in value)) return null;
  const record = value as {
    type?: unknown;
    text?: unknown;
    code?: unknown;
    message?: unknown;
    id?: unknown;
    serverName?: unknown;
    toolName?: unknown;
    arguments?: unknown;
    content?: unknown;
    isError?: unknown;
  };
  if (record.type === "done") return { type: "done" };
  if (record.type === "delta" && typeof record.text === "string" && record.text.length > 0) {
    return { type: "delta", text: record.text };
  }
  if (record.type === "tool" && typeof record.id === "string" && typeof record.toolName === "string") {
    return {
      type: "tool",
      id: record.id,
      serverName: typeof record.serverName === "string" ? record.serverName : "MCP",
      toolName: record.toolName,
      arguments: isRecord(record.arguments) ? record.arguments : {},
    };
  }
  if (record.type === "tool-result" && typeof record.id === "string" && typeof record.content === "string") {
    return { type: "tool-result", id: record.id, content: record.content, isError: record.isError === true };
  }
  if (
    record.type === "error" &&
    typeof record.code === "string" &&
    typeof record.message === "string"
  ) {
    return { type: "error", code: record.code, message: record.message };
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
