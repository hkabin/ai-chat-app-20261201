import { pairsFromRecord, validateHttpUrl } from "./form";
import type { InspectorServer, TransportKind } from "./types";

const example = {
  mcpServers: {
    filesystem: {
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "."],
      env: { NODE_ENV: "development" },
    },
    docs: {
      url: "http://127.0.0.1:3001/mcp",
      headers: { "X-Client": "inspector" },
    },
  },
};

export const EXAMPLE_MCP_CONFIG = `${JSON.stringify(example, null, 2)}\n`;

export function toMcpConfig(servers: InspectorServer[]): string {
  const mcpServers: Record<string, Record<string, unknown>> = {};
  for (const server of servers) {
    if (server.transport === "stdio") {
      const entry: Record<string, unknown> = { command: server.command };
      if (server.args.length > 0) entry.args = server.args;
      const env = recordFromPairs(server.env);
      if (Object.keys(env).length > 0) entry.env = env;
      mcpServers[server.name] = entry;
      continue;
    }
    const entry: Record<string, unknown> = { url: server.url };
    const headers = recordFromPairs(server.headers);
    if (Object.keys(headers).length > 0) entry.headers = headers;
    mcpServers[server.name] = entry;
  }
  return `${JSON.stringify({ mcpServers }, null, 2)}\n`;
}

export function fromMcpConfig(text: string): { servers: InspectorServer[] } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, "").trim());
  } catch {
    return { error: "JSON 형식이 올바르지 않습니다." };
  }
  if (!isRecord(data) || !isRecord(data.mcpServers)) {
    return { error: "mcpServers 객체가 있는 JSON을 붙여 넣으세요." };
  }

  const servers: InspectorServer[] = [];
  for (const [name, value] of Object.entries(data.mcpServers)) {
    if (!name.trim()) return { error: "서버 이름이 비어 있습니다." };
    if (name.length > 80) return { error: `${name} 이름은 80자 이하이어야 합니다.` };
    if (!isRecord(value)) return { error: `${name} 설정은 객체여야 합니다.` };
    const parsed = parseServer(name, value);
    if ("error" in parsed) return parsed;
    servers.push(parsed.server);
  }
  return { servers };
}

function parseServer(
  name: string,
  value: Record<string, unknown>,
): { server: InspectorServer } | { error: string } {
  const transport = readTransport(value);
  if (transport === "sse") {
    return { error: `${name}: SSE는 가져올 수 없습니다. STDIO 또는 Streamable HTTP만 사용할 수 있습니다.` };
  }
  if (transport === "unknown") {
    return { error: `${name}의 type은 STDIO 또는 Streamable HTTP만 사용할 수 있습니다.` };
  }

  const hasCommand = typeof value.command === "string" && value.command.trim().length > 0;
  const hasUrl = typeof value.url === "string" && value.url.trim().length > 0;
  const resolved = transport === "missing" ? inferTransport(name, hasCommand, hasUrl) : transport;
  if (typeof resolved !== "string") return resolved;

  if (resolved === "stdio") return parseStdio(name, value);
  return parseHttp(name, value);
}

function parseStdio(
  name: string,
  value: Record<string, unknown>,
): { server: InspectorServer } | { error: string } {
  if (typeof value.command !== "string" || !value.command.trim()) {
    return { error: `${name}에 command가 없습니다.` };
  }
  const args = readArgs(value.args);
  if ("error" in args) return { error: `${name}의 ${args.error}` };
  const env = readStringRecord(value.env, `${name}의 env`);
  if ("error" in env) return env;
  return {
    server: createServer({
      name,
      transport: "stdio",
      command: value.command.trim(),
      args: args.values,
      env: pairsFromRecord(env.values),
      url: "",
      headers: [],
    }),
  };
}

function parseHttp(
  name: string,
  value: Record<string, unknown>,
): { server: InspectorServer } | { error: string } {
  if (typeof value.url !== "string" || !value.url.trim()) {
    return { error: `${name}에 url이 없습니다.` };
  }
  const url = value.url.trim();
  const urlError = validateHttpUrl(url);
  if (urlError) return { error: `${name}의 ${urlError}` };
  const headers = readStringRecord(value.headers, `${name}의 headers`);
  if ("error" in headers) return headers;
  return {
    server: createServer({
      name,
      transport: "http",
      command: "",
      args: [],
      env: [],
      url,
      headers: pairsFromRecord(headers.values),
    }),
  };
}

function createServer(
  input: Omit<InspectorServer, "id" | "status" | "catalog" | "error">,
): InspectorServer {
  return {
    ...input,
    id: crypto.randomUUID(),
    status: "disconnected",
    catalog: null,
    error: null,
  };
}

function inferTransport(
  name: string,
  hasCommand: boolean,
  hasUrl: boolean,
): TransportKind | { error: string } {
  if (hasCommand && hasUrl) {
    return { error: `${name}에 command와 url이 함께 있습니다. type을 stdio 또는 http로 지정하세요.` };
  }
  if (hasUrl) return "http";
  if (hasCommand) return "stdio";
  return { error: `${name}에서 command 또는 url을 찾지 못했습니다.` };
}

function readTransport(value: Record<string, unknown>): TransportKind | "sse" | "unknown" | "missing" {
  const raw = value.type ?? value.transport;
  if (raw === undefined) return "missing";
  if (typeof raw !== "string") return "unknown";
  const normalized = raw.toLowerCase().replace(/_/g, "-").replace(/\s+/g, "-");
  if (normalized === "stdio") return "stdio";
  if (normalized === "http" || normalized === "streamable-http") return "http";
  if (normalized === "sse") return "sse";
  return "unknown";
}

function readArgs(value: unknown): { values: string[] } | { error: string } {
  if (value === undefined) return { values: [] };
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return { values: value.map((item) => item.trim()).filter(Boolean) };
  }
  return { error: "args는 문자열 배열이어야 합니다." };
}

function readStringRecord(
  value: unknown,
  label: string,
): { values: Record<string, string> } | { error: string } {
  if (value === undefined) return { values: {} };
  if (!isRecord(value)) return { error: `${label}는 객체여야 합니다.` };
  const values: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") return { error: `${label}.${key} 값은 문자열이어야 합니다.` };
    values[key] = entry;
  }
  return { values };
}

function recordFromPairs(pairs: { key: string; value: string }[]): Record<string, string> {
  return Object.fromEntries(pairs.map((pair) => [pair.key, pair.value]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
