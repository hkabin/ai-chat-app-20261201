import { GoogleGenAI, type Content, type FunctionCall, type FunctionDeclaration, type Part } from "@google/genai";
import type { ChatRequestMessage } from "@/lib/chat/types";

const MAX_MESSAGES = 40;
const MAX_CONTENT_LENGTH = 8000;

export class ChatRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatRequestError";
  }
}

export function parseChatMessages(body: unknown): ChatRequestMessage[] {
  if (typeof body !== "object" || body === null || !("messages" in body)) {
    throw new ChatRequestError("요청 형식이 올바르지 않습니다.");
  }

  const messages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ChatRequestError("메시지를 입력해 주세요.");
  }

  const parsed: ChatRequestMessage[] = [];
  for (const message of messages) {
    if (typeof message !== "object" || message === null) {
      throw new ChatRequestError("요청 형식이 올바르지 않습니다.");
    }
    const role = (message as { role?: unknown }).role;
    const content = (message as { content?: unknown }).content;
    if (role !== "user" && role !== "assistant") {
      throw new ChatRequestError("요청 형식이 올바르지 않습니다.");
    }
    if (typeof content !== "string") {
      throw new ChatRequestError("요청 형식이 올바르지 않습니다.");
    }
    if (content.length > MAX_CONTENT_LENGTH) {
      throw new ChatRequestError("메시지가 너무 깁니다. 조금 짧게 보내 주세요.");
    }
    if (content.trim().length === 0) continue;
    parsed.push({ role, content });
  }

  const recent = parsed.slice(-MAX_MESSAGES);
  while (recent[0]?.role === "assistant") recent.shift();
  const last = recent[recent.length - 1];
  if (!last || last.role !== "user") {
    throw new ChatRequestError("마지막 메시지는 사용자 질문이어야 합니다.");
  }
  return recent;
}

const BASE_INSTRUCTION =
  "당신은 유용한 대화 상대입니다. 사용자가 쓴 언어로 답하고, 필요한 만큼만 명확하게 설명합니다.";
const TOOL_INSTRUCTION = `${BASE_INSTRUCTION} MCP 도구가 있으면 필요할 때만 호출하고, 도구 결과를 바탕으로 최종 답을 작성합니다.`;

export function toGeminiContents(messages: ChatRequestMessage[]): Content[] {
  return toContents(messages);
}

export async function* streamGeminiReply(
  messages: ChatRequestMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  yield* streamGeminiTurn(toContents(messages), [], signal);
}

export async function* streamGeminiTurn(
  contents: Content[],
  declarations: FunctionDeclaration[],
  signal: AbortSignal,
): AsyncGenerator<string, { calls: FunctionCall[]; parts: Part[] }> {
  const { ai, model } = requireModel();
  const response = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      abortSignal: signal,
      systemInstruction: declarations.length > 0 ? TOOL_INSTRUCTION : BASE_INSTRUCTION,
      tools: declarations.length > 0 ? [{ functionDeclarations: declarations }] : undefined,
    },
  });

  const parts: Part[] = [];
  const calls: FunctionCall[] = [];
  for await (const chunk of response) {
    if (signal.aborted) return { calls, parts };
    for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
      parts.push(part);
      if (part.thought) continue;
      if (part.text) yield part.text;
      if (part.functionCall?.name) calls.push(part.functionCall);
    }
  }
  return { calls, parts };
}

export async function summarizeQuestionTitle(question: string, signal: AbortSignal): Promise<string> {
  const { ai, model } = requireModel();
  try {
    return await collectTitle(ai, model, question, signal);
  } catch (error) {
    if (signal.aborted || !isTemporaryLlmError(error)) throw error;
    await waitForRetry(signal, 1500);
    return collectTitle(ai, model, question, signal);
  }
}

async function collectTitle(
  ai: GoogleGenAI,
  model: string,
  question: string,
  signal: AbortSignal,
): Promise<string> {
  const response = await ai.models.generateContentStream({
    model,
    contents: question,
    config: {
      abortSignal: signal,
      temperature: 0.2,
      maxOutputTokens: 256,
      systemInstruction:
        "당신은 채팅방 제목을 짓습니다. 질문의 핵심만 한 줄로 요약하고, 길이는 40자에서 55자 사이로 맞춥니다. 핵심이 그보다 짧으면 글을 늘리지 마세요. 60자는 넘기지 마세요. 질문과 같은 언어를 쓰고, 따옴표와 마크다운은 넣지 마세요.",
    },
  });

  let text = "";
  for await (const chunk of response) {
    if (signal.aborted) return text;
    if (chunk.text) text += chunk.text;
  }
  return text;
}

function isTemporaryLlmError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const status = (error as { status?: unknown }).status;
  return status === 429 || (typeof status === "number" && status >= 500);
}

function waitForRetry(signal: AbortSignal, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function requireModel(): { ai: GoogleGenAI; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_MODEL?.trim() || process.env.LLM_MODEL?.trim() || "";
  if (!apiKey) throw new Error("Gemini API key is not configured");
  if (!model) throw new Error("Gemini model is not configured");
  return { ai: new GoogleGenAI({ apiKey }), model };
}

function toContents(messages: ChatRequestMessage[]): Content[] {
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const message of messages) {
    const role = message.role === "assistant" ? "model" : "user";
    const previous = contents[contents.length - 1];
    if (previous && previous.role === role) {
      previous.parts[0] = { text: `${previous.parts[0].text}\n\n${message.content}` };
      continue;
    }
    contents.push({ role, parts: [{ text: message.content }] });
  }
  return contents;
}
