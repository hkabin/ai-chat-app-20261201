import { mergeLibrary, readLocalLibrary } from "@/lib/chat/storage";
import { syncSecrets } from "@/lib/inspector/secrets";
import { mergeInspector, readLocalInspector } from "@/lib/inspector/persist";
import { getSupabase } from "@/lib/supabase/client";
import { INSPECTOR_KEY, LEGACY_KEY, LIBRARY_KEY, MIGRATED_KEY } from "@/lib/storage/keys";
import { markMigrationReady } from "@/lib/storage/migration-state";

let pending: Promise<boolean> | null = null;

export function migrateLocalStorage(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.localStorage.getItem(MIGRATED_KEY) === "1") {
    markMigrationReady();
    return Promise.resolve(true);
  }
  if (!pending) pending = run().finally(() => {
    pending = null;
  });
  return pending;
}

async function run(): Promise<boolean> {
  try {
    if (window.localStorage.getItem(MIGRATED_KEY) === "1") {
      markMigrationReady();
      return true;
    }
    if (!getSupabase()) return false;
    const library = readLocalLibrary();
    const inspector = readLocalInspector();
    if (library && !(await mergeLibrary(library))) return false;
    if (inspector && !(await mergeInspector(inspector))) return false;
    if (inspector && !syncSecrets(inspector.servers)) return false;
    window.localStorage.removeItem(LIBRARY_KEY);
    window.localStorage.removeItem(LEGACY_KEY);
    window.localStorage.removeItem(INSPECTOR_KEY);
    window.localStorage.setItem(MIGRATED_KEY, "1");
    markMigrationReady();
    return true;
  } catch {
    return false;
  }
}
