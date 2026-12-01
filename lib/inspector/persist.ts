import type { SupabaseClient } from "@supabase/supabase-js";
import { secretValue, syncSecrets } from "@/lib/inspector/secrets";
import type { InspectorServer, KeyValue } from "@/lib/inspector/types";
import { getSupabase } from "@/lib/supabase/client";
import { INSPECTOR_KEY } from "@/lib/storage/keys";
import { migrationReady } from "@/lib/storage/migration-state";

const MAX_SERVERS = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type InspectorRecord = {
  selectedId: string | null;
  servers: InspectorServer[];
};

let replaceMissing = false;

export function resetInspectorCache() {
  replaceMissing = false;
}

export function readLocalInspector(): InspectorRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(INSPECTOR_KEY);
    if (!raw) return null;
    return parseState(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function loadInspector(): Promise<{ record: InspectorRecord | null; error: boolean }> {
  const supabase = getSupabase();
  if (!supabase) return { record: null, error: true };
  const { data, error } = await supabase
    .from("mcp_servers")
    .select("id, name, transport, command, args, url, env_keys, header_keys, connected")
    .limit(MAX_SERVERS);
  if (error || !Array.isArray(data)) return { record: null, error: true };
  const servers = data.flatMap((row) => {
    const server = fromRow(row);
    return server ? [server] : [];
  });
  const { data: state, error: stateError } = await supabase
    .from("ui_state")
    .select("selected_server_id")
    .eq("id", 1)
    .maybeSingle();
  if (stateError) return { record: null, error: true };
  const selectedRaw = state && typeof state.selected_server_id === "string" ? state.selected_server_id : null;
  const selectedId = servers.some((server) => server.id === selectedRaw) ? selectedRaw : (servers[0]?.id ?? null);
  replaceMissing = true;
  return { record: { selectedId, servers }, error: false };
}

export async function saveInspector(servers: InspectorServer[], selectedId: string | null): Promise<boolean> {
  const stored = servers.slice(0, MAX_SERVERS);
  const active = stored.some((server) => server.id === selectedId) ? selectedId : (stored[0]?.id ?? null);
  if (!migrationReady()) {
    writeLocalInspector({ selectedId: active, servers: stored });
    return false;
  }
  const supabase = getSupabase();
  if (!supabase) return false;
  if (stored.length > 0) {
    const { error } = await supabase.from("mcp_servers").upsert(stored.map(toRow));
    if (error) return false;
  }
  const { error: stateError } = await supabase.from("ui_state").upsert({ id: 1, selected_server_id: active });
  if (stateError) return false;
  if (replaceMissing && !(await deleteMissingServers(supabase, stored.map((server) => server.id)))) return false;
  return syncSecrets(stored);
}

export async function mergeInspector(record: InspectorRecord): Promise<boolean> {
  const supabase = getSupabase();
  if (!supabase) return false;
  const stored = record.servers.slice(0, MAX_SERVERS);
  if (stored.length > 0) {
    const { error } = await supabase.from("mcp_servers").upsert(stored.map(toRow));
    if (error) return false;
  }
  const active = stored.some((server) => server.id === record.selectedId) ? record.selectedId : (stored[0]?.id ?? null);
  return fillSelectedServer(supabase, active);
}

function writeLocalInspector(record: InspectorRecord): boolean {
  if (typeof window === "undefined") return false;
  try {
    const servers = record.servers.slice(0, MAX_SERVERS).map(toStored);
    const selectedId = servers.some((server) => server.id === record.selectedId) ? record.selectedId : (servers[0]?.id ?? null);
    window.localStorage.setItem(INSPECTOR_KEY, JSON.stringify({ selectedId, servers }));
    return true;
  } catch {
    return false;
  }
}

async function deleteMissingServers(supabase: SupabaseClient, ids: string[]): Promise<boolean> {
  const query =
    ids.length === 0
      ? supabase.from("mcp_servers").delete().not("id", "is", null)
      : supabase.from("mcp_servers").delete().not("id", "in", `(${ids.join(",")})`);
  const { error } = await query;
  return !error;
}

async function fillSelectedServer(supabase: SupabaseClient, selectedId: string | null): Promise<boolean> {
  if (!selectedId) return true;
  const { data, error } = await supabase.from("ui_state").select("selected_server_id").eq("id", 1).maybeSingle();
  if (error) return false;
  if (!data) {
    const { error: insertError } = await supabase.from("ui_state").insert({ id: 1, selected_server_id: selectedId });
    return !insertError;
  }
  if (data.selected_server_id) return true;
  const { error: updateError } = await supabase
    .from("ui_state")
    .update({ selected_server_id: selectedId })
    .eq("id", 1);
  return !updateError;
}

function toRow(server: InspectorServer) {
  return {
    id: server.id,
    name: server.name.trim().slice(0, 80),
    transport: server.transport,
    command: server.command,
    args: stringList(server.args),
    url: server.url,
    env_keys: envKeys(server.env),
    header_keys: stringList(server.headers.map((pair) => pair.key)),
    connected: server.status !== "disconnected",
  };
}

function toStored(server: InspectorServer) {
  return {
    id: server.id,
    name: server.name,
    transport: server.transport,
    command: server.command,
    args: server.args,
    url: server.url,
    env: storedEnv(server.env),
    headerKeys: server.headers.map((pair) => pair.key),
    connected: server.status !== "disconnected",
  };
}

function fromRow(value: unknown): InspectorServer | null {
  if (!isRecord(value) || typeof value.id !== "string" || !UUID.test(value.id)) return null;
  if (typeof value.name !== "string" || !value.name.trim()) return null;
  if (value.transport !== "stdio" && value.transport !== "http") return null;
  return {
    id: value.id,
    name: value.name.trim().slice(0, 80),
    transport: value.transport,
    command: text(value.command),
    args: stringList(value.args),
    env: envFromKeys(value.id, value.env_keys),
    url: text(value.url),
    headers: pairs(value.header_keys),
    status: value.connected === true ? "connecting" : "disconnected",
    catalog: null,
    error: null,
  };
}

function envKeys(pairs: KeyValue[]): string[] {
  const keys: string[] = [];
  for (const pair of pairs) {
    const key = pair.key.trim();
    if (!key || keys.includes(key)) continue;
    keys.push(key);
    if (keys.length === 64) break;
  }
  return keys;
}

function envFromKeys(serverId: string, value: unknown): KeyValue[] {
  return stringList(value).map((key) => ({
    id: crypto.randomUUID(),
    key,
    value: secretValue(serverId, key),
  }));
}

function storedEnv(pairs: KeyValue[]) {
  return pairs.slice(0, 64).flatMap((pair) => {
    const key = pair.key.trim();
    if (!key) return [];
    if ((key === "CLOUDFLARE_ACCOUNT_ID" || key === "CLOUDFLARE_API_TOKEN") && pair.value && pair.value.length <= 8000) {
      return [{ key, value: pair.value }];
    }
    return [{ key }];
  });
}

function parseState(value: unknown): InspectorRecord | null {
  if (!isRecord(value) || !Array.isArray(value.servers)) return null;
  const servers = value.servers.slice(0, MAX_SERVERS).flatMap((entry) => {
    const server = parseServer(entry);
    return server ? [server] : [];
  });
  const selectedId = typeof value.selectedId === "string" ? value.selectedId : null;
  return {
    selectedId: servers.some((server) => server.id === selectedId) ? selectedId : (servers[0]?.id ?? null),
    servers,
  };
}

function parseServer(value: unknown): InspectorServer | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !UUID.test(value.id)) return null;
  if (typeof value.name !== "string" || !value.name.trim()) return null;
  if (value.transport !== "stdio" && value.transport !== "http") return null;
  return {
    id: value.id,
    name: value.name.trim().slice(0, 80),
    transport: value.transport,
    command: text(value.command),
    args: stringList(value.args),
    env: parseEnv(value.env, value.envKeys),
    url: text(value.url),
    headers: pairs(value.headerKeys),
    status: value.connected === true ? "connecting" : "disconnected",
    catalog: null,
    error: null,
  };
}

function parseEnv(env: unknown, envKeysValue: unknown): KeyValue[] {
  if (Array.isArray(env)) return env.flatMap(parseEnvItem).slice(0, 64);
  return pairs(envKeysValue);
}

function parseEnvItem(item: unknown): KeyValue[] {
  if (typeof item === "string") return pairs([item]);
  if (!isRecord(item) || typeof item.key !== "string" || !item.key.trim()) return [];
  const key = item.key.trim();
  const raw = typeof item.value === "string" ? item.value : "";
  const value = key === "CLOUDFLARE_ACCOUNT_ID" || key === "CLOUDFLARE_API_TOKEN" ? raw.slice(0, 8000) : "";
  return [{ id: crypto.randomUUID(), key, value }];
}

function pairs(value: unknown): KeyValue[] {
  return stringList(value).map((key) => ({ id: crypto.randomUUID(), key, value: "" }));
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).slice(0, 64);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
