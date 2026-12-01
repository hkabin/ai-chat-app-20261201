import { resumeInspectorServers } from "@/lib/inspector/api";
import {
  loadInspector,
  readLocalInspector,
  resetInspectorCache,
  saveInspector,
  type InspectorRecord,
} from "@/lib/inspector/persist";
import type { InspectorServer } from "@/lib/inspector/types";
import { migrateLocalStorage } from "@/lib/storage/migrate";

export type InspectorMemory = InspectorRecord & {
  hydrated: boolean;
  storageError: boolean;
};

const EMPTY: InspectorMemory = { selectedId: null, servers: [], hydrated: false, storageError: false };
const listeners = new Set<() => void>();
const tokens = new Map<string, number>();

let memory: InspectorMemory = EMPTY;
let hydrateStarted = false;
let resumeRequested = false;
let resumeStarted = false;
let generation = 0;
let tail: Promise<void> = Promise.resolve();
let dirty = false;

export function subscribeInspector(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInspectorMemory(): InspectorMemory {
  return typeof window === "undefined" ? EMPTY : memory;
}

export function openInspectorMemory() {
  if (typeof window === "undefined" || hydrateStarted) return;
  hydrateStarted = true;
  const generationAtStart = generation;
  void hydrate(generationAtStart);
}

export function resetInspectorMemory() {
  generation += 1;
  dirty = false;
  hydrateStarted = false;
  resumeRequested = false;
  resumeStarted = false;
  tokens.clear();
  memory = { selectedId: null, servers: [], hydrated: false, storageError: false };
  resetInspectorCache();
  emit();
}

export function getInspectorServerMemory(): InspectorMemory {
  return EMPTY;
}

export function nextInspectorToken(id: string): number {
  const next = (tokens.get(id) ?? 0) + 1;
  tokens.set(id, next);
  return next;
}

export function inspectorToken(id: string): number {
  return tokens.get(id) ?? 0;
}

export function updateInspectorMemory(updater: (current: InspectorMemory) => InspectorRecord) {
  if (!memory.hydrated) return;
  const next = updater(memory);
  const selectedId = next.servers.some((server) => server.id === next.selectedId)
    ? next.selectedId
    : (next.servers[0]?.id ?? null);
  memory = { servers: next.servers, selectedId, hydrated: true, storageError: memory.storageError };
  emit();
  queueSave();
}

export function resumeStoredSessions() {
  if (typeof window === "undefined") return;
  resumeRequested = true;
  if (!memory.hydrated) return;
  startResume();
}

async function hydrate(generationAtStart: number) {
  try {
    await hydrateFromStore(generationAtStart);
  } catch {
    if (generationAtStart !== generation) return;
    memory = { selectedId: null, servers: [], hydrated: true, storageError: true };
    emit();
    if (resumeRequested) startResume();
  }
}

async function hydrateFromStore(generationAtStart: number) {
  const migrated = await migrateLocalStorage();
  if (generationAtStart !== generation) return;
  if (!migrated) {
    const local = readLocalInspector();
    memory = { ...(local ?? { selectedId: null, servers: [] }), hydrated: true, storageError: true };
  } else {
    const result = await loadInspector();
    if (generationAtStart !== generation) return;
    memory = result.record
      ? { ...result.record, hydrated: true, storageError: result.error }
      : { selectedId: null, servers: [], hydrated: true, storageError: true };
  }
  emit();
  if (generationAtStart !== generation) return;
  if (resumeRequested) startResume();
}

function startResume() {
  if (resumeStarted) return;
  resumeStarted = true;
  const ids = memory.servers.filter((server) => server.status === "connecting").map((server) => server.id);
  for (const id of ids) tokens.set(id, 1);
  if (ids.length === 0) return;
  void resumeInspectorServers(ids).then((result) => {
    updateInspectorMemory((current) => ({
      ...current,
      servers: current.servers.map((server) => resumedServer(server, ids, result)),
    }));
  });
}

function resumedServer(
  server: InspectorServer,
  ids: string[],
  result: Awaited<ReturnType<typeof resumeInspectorServers>>,
): InspectorServer {
  if (!ids.includes(server.id) || tokens.get(server.id) !== 1) return server;
  if (server.status !== "connecting") return server;
  if (!result.ok) return { ...server, status: "disconnected", catalog: null, error: result.message };
  const resumed = result.sessions.find((item) => item.id === server.id);
  if (!resumed) {
    return { ...server, status: "disconnected", catalog: null, error: "연결이 끊어졌습니다. 다시 연결하세요." };
  }
  return { ...server, status: "connected", catalog: resumed.catalog, error: null };
}

function queueSave() {
  dirty = true;
  const generationAtSave = generation;
  tail = tail
    .then(async () => {
      if (generationAtSave !== generation || !dirty) return;
      dirty = false;
      const servers = memory.servers;
      const selectedId = memory.selectedId;
      const saved = await saveInspector(servers, selectedId);
      if (generationAtSave !== generation || dirty || memory.storageError === !saved) return;
      memory = { ...memory, storageError: !saved };
      emit();
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

function emit() {
  for (const listener of listeners) listener();
}
