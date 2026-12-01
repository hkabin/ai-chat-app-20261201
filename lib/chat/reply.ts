import type { Content, FunctionCall, FunctionDeclaration, Part } from "@google/genai";
import { redactImages } from "@/lib/inspector/images";
import { streamGeminiReply, streamGeminiTurn, toGeminiContents } from "@/lib/gemini";
import { McpFailure } from "@/lib/mcp/errors";
import { callTool, listSessionTools } from "@/lib/mcp/sessions";
import type { ChatRequestMessage, ChatServerRef, ChatStreamEvent } from "@/lib/chat/types";

const MAX_ROUNDS = 3;
const MAX_CALLS = 8;
const MAX_TOOLS = 32;
const MODEL_RESULT_LIMIT = 20_000;
const CLIENT_RESULT_LIMIT = 1_500_000;

type ToolTarget = {
  serverId: string;
  serverName: string;
  toolName: string;
};

type ToolSet = {
  declarations: FunctionDeclaration[];
  byName: Map<string, ToolTarget>;
};

export async function* streamChatReply(
  messages: ChatRequestMessage[],
  servers: ChatServerRef[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const tools = await loadChatTools(servers, signal);
  if (tools.declarations.length === 0) {
    for await (const text of streamGeminiReply(messages, signal)) {
      if (signal.aborted) return;
      yield { type: "delta", text };
    }
    return;
  }

  let contents = toGeminiContents(messages);
  for (let round = 0; round < MAX_ROUNDS + 1; round += 1) {
    if (signal.aborted) return;
    const allowTools = round < MAX_ROUNDS;
    const ended = yield* readTurn(contents, allowTools ? tools.declarations : [], signal);
    if (signal.aborted || !allowTools || ended.calls.length === 0) return;
    const modelParts = ended.parts.some((part) => part.functionCall)
      ? ended.parts
      : ended.calls.map((call) => ({ functionCall: call }));
    contents = [...contents, { role: "model", parts: modelParts }];
    const responses: Part[] = [];
    for (const call of ended.calls.slice(0, MAX_CALLS)) {
      if (signal.aborted) return;
      if (!call.name) continue;
      responses.push(yield* runCall(call, tools, signal));
    }
    if (responses.length === 0) return;
    contents = [...contents, { role: "user", parts: responses }];
  }
}

export function parseChatServers(body: unknown): ChatServerRef[] {
  if (!isRecord(body) || !Array.isArray(body.servers)) return [];
  const servers: ChatServerRef[] = [];
  for (const entry of body.servers) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !UUID.test(entry.id)) continue;
    const name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim().slice(0, 80) : "MCP";
    servers.push({ id: entry.id, name });
    if (servers.length >= 8) break;
  }
  return servers;
}

async function* readTurn(
  contents: Content[],
  declarations: FunctionDeclaration[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent, { calls: FunctionCall[]; parts: Part[] }> {
  const turn = streamGeminiTurn(contents, declarations, signal);
  while (true) {
    const next = await turn.next();
    if (next.done) return next.value;
    if (next.value) yield { type: "delta", text: next.value };
  }
}

async function* runCall(
  call: FunctionCall,
  tools: ToolSet,
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent, Part> {
  const args = isRecord(call.args) ? call.args : {};
  const target = tools.byName.get(call.name ?? "");
  const id = crypto.randomUUID();
  const serverName = target?.serverName ?? "MCP";
  const toolName = target?.toolName ?? call.name ?? "도구";
  yield { type: "tool", id, serverName, toolName, arguments: args };
  if (!target) {
    const message = "이 대화에서 사용할 수 없는 도구입니다.";
    yield { type: "tool-result", id, content: message, isError: true };
    return functionResult(call, { error: message });
  }
  try {
    const result = await callTool(target.serverId, target.toolName, args, signal);
    yield { type: "tool-result", id, content: clientResult(result), isError: false };
    return functionResult(call, modelOutput(result));
  } catch (error) {
    if (signal.aborted) throw error;
    const message = error instanceof McpFailure ? error.message : "도구를 실행하지 못했습니다.";
    yield { type: "tool-result", id, content: message, isError: true };
    return functionResult(call, { error: message });
  }
}

async function loadChatTools(servers: ChatServerRef[], signal: AbortSignal): Promise<ToolSet> {
  const names = new Map(servers.map((server) => [server.id, server.name]));
  const listed = await listSessionTools([...names.keys()], signal);
  const declarations: FunctionDeclaration[] = [];
  const byName = new Map<string, ToolTarget>();
  const used = new Set<string>();
  listed.forEach((session, index) => {
    for (const tool of session.tools) {
      if (declarations.length >= MAX_TOOLS) return;
      const name = functionName(index, tool.name, used);
      const description = `${names.get(session.id) ?? "MCP"}: ${tool.description || tool.name}`.slice(0, 1000);
      const parameters = parametersJsonSchema(tool.inputSchema);
      declarations.push({
        name,
        description,
        ...(parameters ? { parametersJsonSchema: parameters } : {}),
      });
      byName.set(name, {
        serverId: session.id,
        serverName: names.get(session.id) ?? "MCP",
        toolName: tool.name,
      });
    }
  });
  return { declarations, byName };
}

function functionName(index: number, toolName: string, used: Set<string>): string {
  const cleaned = toolName.replace(/[^a-zA-Z0-9_.:-]/g, "_").replace(/^[^a-zA-Z_]+/, "") || "tool";
  const base = `s${index}_${cleaned}`.slice(0, 120);
  const name = /^[a-zA-Z_]/.test(base) ? base : `s${index}_tool`;
  let unique = name;
  let suffix = 2;
  while (used.has(unique)) {
    unique = `${name.slice(0, 116)}_${suffix}`;
    suffix += 1;
  }
  used.add(unique);
  return unique;
}

function parametersJsonSchema(schema: unknown): Record<string, unknown> | undefined {
  const simplified = simplifySchema(schema, 0);
  if (!simplified || simplified.type !== "object" || !isRecord(simplified.properties)) return undefined;
  if (Object.keys(simplified.properties).length === 0) return undefined;
  return simplified;
}

function simplifySchema(schema: unknown, depth: number): Record<string, unknown> | undefined {
  if (!isRecord(schema) || depth > 6) return undefined;
  const next: Record<string, unknown> = {};
  if (typeof schema.type === "string") next.type = schema.type === "integer" ? "integer" : schema.type;
  if (typeof schema.description === "string") next.description = schema.description.slice(0, 400);
  if (Array.isArray(schema.enum)) next.enum = schema.enum.slice(0, 32);
  if (isRecord(schema.properties)) {
    const properties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema.properties)) {
      const child = simplifySchema(value, depth + 1);
      if (child && key) properties[key.slice(0, 64)] = child;
    }
    next.type = "object";
    next.properties = properties;
  }
  if (schema.items) {
    const items = simplifySchema(schema.items, depth + 1);
    if (items) next.items = items;
  }
  if (Array.isArray(schema.required)) {
    next.required = schema.required.filter((item): item is string => typeof item === "string").slice(0, 32);
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function clientResult(value: unknown): string {
  const json = JSON.stringify(value, null, 2) ?? "null";
  if (json.length <= CLIENT_RESULT_LIMIT) return json;
  return JSON.stringify(redactImages(value), null, 2).slice(0, MODEL_RESULT_LIMIT);
}

function modelOutput(value: unknown): Record<string, unknown> {
  const redacted = redactImages(value);
  const json = JSON.stringify(redacted) ?? "null";
  if (json.length > MODEL_RESULT_LIMIT) return { output: json.slice(0, MODEL_RESULT_LIMIT), truncated: true };
  if (isRecord(redacted)) return redacted;
  return { output: redacted };
}

function functionResult(call: FunctionCall, response: Record<string, unknown>): Part {
  return { functionResponse: { name: call.name, id: call.id, response } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
