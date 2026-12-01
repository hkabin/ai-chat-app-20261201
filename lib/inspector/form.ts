import type { InspectorServer, KeyValue, ServerDraft } from "./types";

const NAME_MAX = 80;

export function createKeyValue(): KeyValue {
  return { id: crypto.randomUUID(), key: "", value: "" };
}

export function createDraft(): ServerDraft {
  return {
    id: null,
    name: "",
    transport: "stdio",
    command: "",
    argsText: "",
    env: [createKeyValue()],
    url: "",
    headers: [createKeyValue()],
  };
}

export function serverToDraft(server: InspectorServer): ServerDraft {
  return {
    id: server.id,
    name: server.name,
    transport: server.transport,
    command: server.command,
    argsText: server.args.join("\n"),
    env: server.env.length > 0 ? server.env.map(copyPair) : [createKeyValue()],
    url: server.url,
    headers: server.headers.length > 0 ? server.headers.map(copyPair) : [createKeyValue()],
  };
}

export function pairsFromRecord(record: Record<string, string>): KeyValue[] {
  return Object.entries(record).map(([key, value]) => ({
    id: crypto.randomUUID(),
    key,
    value,
  }));
}

export function validateHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "URL은 http:// 또는 https://로 시작해야 합니다.";
    }
    return null;
  } catch {
    return "URL 형식이 올바르지 않습니다.";
  }
}

export function validateDraft(
  draft: ServerDraft,
  otherNames: string[],
): { server: InspectorServer } | { error: string } {
  const name = draft.name.trim();
  if (!name) return { error: "이름을 입력하세요." };
  if (name.length > NAME_MAX) return { error: `이름은 ${NAME_MAX}자 이하로 입력하세요.` };
  if (otherNames.includes(name)) return { error: "같은 이름의 서버가 있습니다." };

  const env = collectPairs(draft.env, "환경 변수");
  if ("error" in env) return env;
  const headers = collectPairs(draft.headers, "헤더");
  if ("error" in headers) return headers;

  const command = draft.command.trim();
  const args = draft.argsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const url = draft.url.trim();

  if (draft.transport === "stdio") {
    if (!command) return { error: "명령을 입력하세요." };
  } else {
    if (!url) return { error: "URL을 입력하세요." };
    const urlError = validateHttpUrl(url);
    if (urlError) return { error: urlError };
  }

  return {
    server: {
      id: draft.id ?? crypto.randomUUID(),
      name,
      transport: draft.transport,
      command,
      args,
      env: env.pairs,
      url,
      headers: headers.pairs,
      status: "disconnected",
      catalog: null,
      error: null,
    },
  };
}

function copyPair(pair: KeyValue): KeyValue {
  return { id: pair.id, key: pair.key, value: pair.value };
}

function collectPairs(
  rows: KeyValue[],
  label: string,
): { pairs: KeyValue[] } | { error: string } {
  const pairs: KeyValue[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.key.trim();
    if (!key && !row.value) continue;
    if (!key) return { error: `${label} 이름을 입력하세요.` };
    if (seen.has(key)) return { error: `${label} 이름이 중복되었습니다: ${key}` };
    seen.add(key);
    pairs.push({ id: row.id, key, value: row.value });
  }
  return { pairs };
}
