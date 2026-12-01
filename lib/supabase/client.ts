import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const globalClient = globalThis as typeof globalThis & {
  __aiChatSupabase?: SupabaseClient | null;
};

export function getSupabase(): SupabaseClient | null {
  if (globalClient.__aiChatSupabase !== undefined) return globalClient.__aiChatSupabase;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    globalClient.__aiChatSupabase = null;
    return null;
  }
  globalClient.__aiChatSupabase = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return globalClient.__aiChatSupabase;
}
