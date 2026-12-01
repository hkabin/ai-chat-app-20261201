import type { InspectorServer, ServerCatalog } from "./types";

type ApiResult<T> = { ok: true; value: T } | { ok: false; message: string; status: number };

export function connectInspectorServer(server: InspectorServer) {
  return post<{ catalog: ServerCatalog }>({
    action: "connect",
    id: server.id,
    transport: server.transport,
    command: server.command,
    args: server.args,
    env: Object.fromEntries(server.env.map((pair) => [pair.key, pair.value])),
    url: server.url,
    headers: Object.fromEntries(server.headers.map((pair) => [pair.key, pair.value])),
  }).then((result) => {
    if (!result.ok) return result;
    if (!isCatalog(result.value.catalog)) {
      return { ok: false as const, message: "서버 목록을 읽지 못했습니다.", status: 502 };
    }
    return { ok: true as const, catalog: result.value.catalog };
  });
}

export function closeInspectorServer(id: string) {
  return post<{ closed: boolean }>({ action: "close", id });
}

export function resumeInspectorServers(ids: string[]) {
  return post<{ sessions: { id: string; catalog: ServerCatalog }[] }>({ action: "resume", ids }).then((result) => {
    if (!result.ok) return result;
    const sessions = Array.isArray(result.value.sessions) ? result.value.sessions.filter(isResumed) : [];
    return { ok: true as const, sessions };
  });
}

function isResumed(value: unknown): value is { id: string; catalog: ServerCatalog } {
  return isRecord(value) && typeof value.id === "string" && isCatalog(value.catalog);
}

export function closeAllInspectorServers() {
  return post<{ closed: boolean }>({ action: "close-all" }, true);
}

export function callInspectorTool(id: string, name: string, args: Record<string, unknown>) {
  return post<{ result: unknown }>({ action: "call-tool", id, name, arguments: args }).then((result) =>
    result.ok ? { ok: true as const, result: result.value.result } : result,
  );
}

export function readInspectorResource(id: string, uri: string) {
  return post<{ result: unknown }>({ action: "read-resource", id, uri }).then((result) =>
    result.ok ? { ok: true as const, result: result.value.result } : result,
  );
}

export function getInspectorPrompt(id: string, name: string, args: Record<string, string>) {
  return post<{ result: unknown }>({ action: "get-prompt", id, name, arguments: args }).then((result) =>
    result.ok ? { ok: true as const, result: result.value.result } : result,
  );
}

async function post<T>(body: unknown, keepalive = false): Promise<ApiResult<T>> {
  try {
    const response = await fetch("/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      keepalive,
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        isRecord(payload) && typeof payload.message === "string"
          ? payload.message
          : "요청을 처리하지 못했습니다.";
      return { ok: false, message, status: response.status };
    }
    return { ok: true, value: payload as T };
  } catch {
    return { ok: false, message: "서버에 요청하지 못했습니다.", status: 0 };
  }
}

function isCatalog(value: unknown): value is ServerCatalog {
  return (
    isRecord(value) &&
    Array.isArray(value.tools) &&
    Array.isArray(value.resources) &&
    Array.isArray(value.prompts)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
