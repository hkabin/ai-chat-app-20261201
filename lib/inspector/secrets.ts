import type { InspectorServer } from "@/lib/inspector/types";
import { SECRETS_KEY } from "@/lib/storage/keys";

const ENV_VALUE_MAX = 8000;

type PersistedEnvKey = "CLOUDFLARE_ACCOUNT_ID" | "CLOUDFLARE_API_TOKEN";
type SecretValues = Partial<Record<PersistedEnvKey, string>>;

export function isPersistedEnvKey(key: string): key is PersistedEnvKey {
  return key === "CLOUDFLARE_ACCOUNT_ID" || key === "CLOUDFLARE_API_TOKEN";
}

export function syncSecrets(servers: InspectorServer[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    const next: Record<string, SecretValues> = {};
    for (const server of servers) {
      const values: SecretValues = {};
      for (const pair of server.env) {
        if (!isPersistedEnvKey(pair.key) || !pair.value) continue;
        values[pair.key] = pair.value.slice(0, ENV_VALUE_MAX);
      }
      if (Object.keys(values).length > 0) next[server.id] = values;
    }
    window.localStorage.setItem(SECRETS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function secretValue(serverId: string, key: string): string {
  if (!isPersistedEnvKey(key)) return "";
  const values = readMap()[serverId];
  const value = values?.[key];
  return typeof value === "string" ? value.slice(0, ENV_VALUE_MAX) : "";
}

function readMap(): Record<string, SecretValues> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SECRETS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, SecretValues>;
  } catch {
    return {};
  }
}
