import { McpFailure } from "@/lib/mcp/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

export type ConnectInput = {
  id: string;
  transport: "stdio" | "http";
  command: string;
  args: string[];
  env: Record<string, string>;
  url: string;
  headers: Record<string, string>;
};

export type SessionAction =
  | { action: "connect"; input: ConnectInput }
  | { action: "close"; id: string }
  | { action: "close-all" }
  | { action: "resume"; ids: string[] }
  | { action: "call-tool"; id: string; name: string; arguments: Record<string, unknown> }
  | { action: "read-resource"; id: string; uri: string }
  | { action: "get-prompt"; id: string; name: string; arguments: Record<string, string> };

export function parseSessionAction(body: unknown): SessionAction {
  if (!isRecord(body) || typeof body.action !== "string") {
    throw new McpFailure("요청 형식이 올바르지 않습니다.", 400);
  }
  if (body.action === "close-all") return { action: "close-all" };
  if (body.action === "close") return { action: "close", id: readId(body.id) };
  if (body.action === "resume") return { action: "resume", ids: readIds(body.ids) };
  if (body.action === "connect") return { action: "connect", input: readConnect(body) };
  if (body.action === "call-tool") {
    return {
      action: "call-tool",
      id: readId(body.id),
      name: readName(body.name),
      arguments: readArguments(body.arguments),
    };
  }
  if (body.action === "read-resource") {
    return { action: "read-resource", id: readId(body.id), uri: readUri(body.uri) };
  }
  if (body.action === "get-prompt") {
    return {
      action: "get-prompt",
      id: readId(body.id),
      name: readName(body.name),
      arguments: readStringArguments(body.arguments),
    };
  }
  throw new McpFailure("요청 형식이 올바르지 않습니다.", 400);
}

function readConnect(body: Record<string, unknown>): ConnectInput {
  const transport = body.transport === "stdio" || body.transport === "http" ? body.transport : null;
  if (!transport) throw new McpFailure("지원하지 않는 연결 방식입니다.", 400);
  const command = typeof body.command === "string" ? body.command.trim() : "";
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (transport === "stdio") {
    if (!command || command.length > 500 || command.includes("\0")) {
      throw new McpFailure("명령을 확인하세요.", 400);
    }
  } else if (!isHttpUrl(url)) {
    throw new McpFailure("URL은 http:// 또는 https://로 시작해야 합니다.", 400);
  }
  return {
    id: readId(body.id),
    transport,
    command,
    args: readArgs(body.args),
    env: readStringRecord(body.env, "환경 변수"),
    url,
    headers: readHeaders(body.headers),
  };
}

function readId(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new McpFailure("서버를 찾지 못했습니다.", 400);
  }
  return value;
}

function readIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 40) {
    throw new McpFailure("서버 목록을 확인하세요.", 400);
  }
  return [...new Set(value.map((item) => readId(item)))];
}

function readName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 200) {
    throw new McpFailure("이름을 확인하세요.", 400);
  }
  return value;
}

function readUri(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 2000) {
    throw new McpFailure("리소스 URI를 확인하세요.", 400);
  }
  return value;
}

function readArgs(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 64 || value.some((item) => typeof item !== "string")) {
    throw new McpFailure("명령 인자는 문자열 목록이어야 합니다.", 400);
  }
  if (value.some((item) => item.length > 4000 || item.includes("\0"))) {
    throw new McpFailure("명령 인자가 너무 깁니다.", 400);
  }
  return value;
}

function readArguments(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new McpFailure("인자는 객체여야 합니다.", 400);
  assertJsonSize(value);
  return value;
}

function readStringArguments(value: unknown): Record<string, string> {
  const record = readArguments(value);
  const args: Record<string, string> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry !== "string") throw new McpFailure("프롬프트 인자는 문자열이어야 합니다.", 400);
    args[key] = entry;
  }
  return args;
}

function readStringRecord(value: unknown, label: string): Record<string, string> {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new McpFailure(`${label} 형식이 올바르지 않습니다.`, 400);
  const entries = Object.entries(value);
  if (entries.length > 40) throw new McpFailure(`${label}는 40개까지 입력할 수 있습니다.`, 400);
  const record: Record<string, string> = {};
  for (const [key, entry] of entries) {
    if (!key || key.length > 128 || /[\s=\u0000]/.test(key) || typeof entry !== "string" || entry.length > 8000) {
      throw new McpFailure(`${label} 이름과 값을 확인하세요.`, 400);
    }
    record[key] = entry;
  }
  return record;
}

function readHeaders(value: unknown): Record<string, string> {
  const record = readStringRecord(value, "헤더");
  for (const key of Object.keys(record)) {
    if (!HEADER_NAME.test(key)) throw new McpFailure("헤더 이름을 확인하세요.", 400);
  }
  return record;
}

function isHttpUrl(value: string): boolean {
  if (!value || value.length > 2000) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    return true;
  } catch {
    return false;
  }
}

function assertJsonSize(value: unknown) {
  const json = JSON.stringify(value);
  if (json.length > 100_000) throw new McpFailure("인자가 너무 큽니다.", 400);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
