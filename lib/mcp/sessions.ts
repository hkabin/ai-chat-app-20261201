import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ServerCatalog } from "@/lib/inspector/types";
import type { ConnectInput } from "@/lib/mcp/body";
import { toCatalog } from "@/lib/mcp/catalog";
import { explainMcpError, isSkippableListError, McpFailure } from "@/lib/mcp/errors";
import { maskSecrets } from "@/lib/chat/errors";

const MAX_SESSIONS = 8;
const STORE_KEY = Symbol.for("ai-chat-app.mcp-sessions");

type LiveSession = {
  client: Client;
  close: () => Promise<void>;
};

type SessionStore = {
  sessions: Map<string, LiveSession>;
  generation: Map<string, number>;
  pending: Map<string, AbortController>;
};

type Root = typeof globalThis & { [STORE_KEY]?: SessionStore };

export async function openSession(input: ConnectInput, signal: AbortSignal): Promise<ServerCatalog> {
  const bucket = store();
  const generation = (bucket.generation.get(input.id) ?? 0) + 1;
  bucket.generation.set(input.id, generation);
  bucket.pending.get(input.id)?.abort();
  const abort = new AbortController();
  bucket.pending.set(input.id, abort);
  const linked = AbortSignal.any([signal, abort.signal]);

  const previous = bucket.sessions.get(input.id);
  bucket.sessions.delete(input.id);
  if (previous) await previous.close().catch(() => undefined);

  try {
    assertCurrent(input.id, generation);
    if (bucket.sessions.size >= MAX_SESSIONS) {
      throw new McpFailure(
        "연결은 한 번에 8개까지 가능합니다. 다른 서버의 연결을 해제한 뒤 다시 시도하세요.",
        400,
      );
    }
    return await startSession(input, generation, linked);
  } finally {
    if (bucket.pending.get(input.id) === abort) bucket.pending.delete(input.id);
  }
}

export async function callTool(
  id: string,
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
): Promise<unknown> {
  const params = Object.keys(args).length > 0 ? { name, arguments: args } : { name };
  return toJsonable(
    await requireSession(id).callTool(params, {
      signal,
      timeout: 60_000,
      resetTimeoutOnProgress: true,
      maxTotalTimeout: 120_000,
    }),
  );
}

export async function readResource(id: string, uri: string, signal: AbortSignal): Promise<unknown> {
  return toJsonable(
    await requireSession(id).readResource({ uri }, { signal, timeout: 30_000 }),
  );
}

export async function getPrompt(
  id: string,
  name: string,
  args: Record<string, string>,
  signal: AbortSignal,
): Promise<unknown> {
  const params = Object.keys(args).length > 0 ? { name, arguments: args } : { name };
  return toJsonable(await requireSession(id).getPrompt(params, { signal, timeout: 30_000 }));
}

export async function closeSession(id: string): Promise<void> {
  const bucket = store();
  bucket.generation.set(id, (bucket.generation.get(id) ?? 0) + 1);
  bucket.pending.get(id)?.abort();
  bucket.pending.delete(id);
  const live = bucket.sessions.get(id);
  bucket.sessions.delete(id);
  if (live) await live.close().catch(() => undefined);
}

export async function closeAllSessions(): Promise<void> {
  await Promise.all([...store().sessions.keys()].map((id) => closeSession(id)));
}

export async function listSessionTools(
  ids: string[],
  signal: AbortSignal,
): Promise<{ id: string; tools: ServerCatalog["tools"] }[]> {
  const options = { signal, timeout: 20_000 };
  const rows = await Promise.all(
    ids.map(async (id) => {
      const client = store().sessions.get(id)?.client;
      if (!client) return null;
      try {
        const tools = await optionalList(client.listTools(undefined, options), (result) => result.tools);
        return { id, tools: toCatalog(tools, [], []).tools };
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((row): row is { id: string; tools: ServerCatalog["tools"] } => row !== null);
}

export async function resumeSessions(
  ids: string[],
  signal: AbortSignal,
): Promise<{ id: string; catalog: ServerCatalog }[]> {
  const bucket = store();
  const rows = await Promise.all(
    ids.map(async (id) => {
      const client = bucket.sessions.get(id)?.client;
      if (!client) return null;
      try {
        return { id, catalog: await loadCatalog(client, signal) };
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((row): row is { id: string; catalog: ServerCatalog } => row !== null);
}

async function startSession(
  input: ConnectInput,
  generation: number,
  signal: AbortSignal,
): Promise<ServerCatalog> {
  const stderr = createStderrBuffer();
  const client = new Client(
    { name: "ai-chat-app", version: "0.1.0" },
    { versionNegotiation: { mode: "auto", probe: { timeoutMs: 8_000, maxRetries: 0 } } },
  );
  const transport = createTransport(input, stderr);
  let settled = false;
  try {
    assertCurrent(input.id, generation);
    await client.connect(transport, {
      signal,
      timeout: input.transport === "stdio" ? 120_000 : 30_000,
    });
    const catalog = await loadCatalog(client, signal);
    assertCurrent(input.id, generation);
    if (signal.aborted) throw new McpFailure("연결이 취소되었습니다.", 400);
    store().sessions.set(input.id, { client, close: () => client.close() });
    settled = true;
    return catalog;
  } catch (error) {
    await wait(200);
    throw explainMcpError(error, stderr.read());
  } finally {
    if (!settled) await client.close().catch(() => undefined);
  }
}

function createTransport(input: ConnectInput, stderr: StderrBuffer) {
  if (input.transport === "stdio") {
    const transport = new StdioClientTransport({
      command: input.command,
      args: input.args,
      env: { ...getDefaultEnvironment(), ...input.env },
      stderr: "pipe",
    });
    stderr.attach(transport.stderr);
    return transport;
  }
  const headers = Object.keys(input.headers).length > 0 ? input.headers : undefined;
  return new StreamableHTTPClientTransport(new URL(input.url), {
    requestInit: headers ? { headers } : undefined,
  });
}

async function loadCatalog(client: Client, signal: AbortSignal): Promise<ServerCatalog> {
  const options = { signal, timeout: 20_000 };
  const [tools, resources, prompts] = await Promise.all([
    optionalList(client.listTools(undefined, options), (result) => result.tools),
    optionalList(client.listResources(undefined, options), (result) => result.resources),
    optionalList(client.listPrompts(undefined, options), (result) => result.prompts),
  ]);
  return toCatalog(tools, resources, prompts);
}

async function optionalList<T>(request: Promise<T>, read: (result: T) => unknown): Promise<unknown> {
  try {
    return read(await request);
  } catch (error) {
    if (isSkippableListError(error)) return [];
    throw error;
  }
}

function requireSession(id: string): Client {
  const live = store().sessions.get(id);
  if (!live) throw new McpFailure("연결이 끊어졌습니다. 다시 연결하세요.", 404);
  return live.client;
}

function assertCurrent(id: string, generation: number) {
  if (store().generation.get(id) !== generation) {
    throw new McpFailure("연결이 취소되었습니다.", 400);
  }
}

type StderrChunk = Buffer | string;

type StderrStream = {
  on(event: "data", listener: (chunk: StderrChunk) => void): void;
};

type StderrBuffer = {
  attach: (stream: StderrStream | null) => void;
  read: () => string;
};

function createStderrBuffer(): StderrBuffer {
  let text = "";
  return {
    attach(stream) {
      stream?.on("data", (chunk) => {
        if (text.length >= 4_000) return;
        const piece = typeof chunk === "string" ? chunk : chunk.toString("utf8");
        text = maskSecrets(text + piece).slice(-4_000);
      });
    },
    read: () => text,
  };
}

function toJsonable(value: unknown): unknown {
  try {
    const json = JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item));
    if (!json) return null;
    if (json.length > 12_000_000) return { truncated: true, preview: json.slice(0, 12_000_000) };
    return JSON.parse(json) as unknown;
  } catch {
    throw new McpFailure("결과를 표시할 수 없습니다.", 502);
  }
}

function store(): SessionStore {
  const root = globalThis as Root;
  if (!root[STORE_KEY]) {
    root[STORE_KEY] = { sessions: new Map(), generation: new Map(), pending: new Map() };
  }
  return root[STORE_KEY];
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
