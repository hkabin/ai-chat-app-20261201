import type { AuthError, Session } from "@supabase/supabase-js";
import { resetStoredSession } from "@/lib/chat/session";
import { resetInspectorMemory } from "@/lib/inspector/storage";
import { getSupabase } from "@/lib/supabase/client";

export type AuthSnapshot = {
  ready: boolean;
  email: string;
  userId: string;
};

const EMPTY: AuthSnapshot = { ready: false, email: "", userId: "" };

let snapshot: AuthSnapshot = EMPTY;
let started = false;
const listeners = new Set<() => void>();

export function subscribeAuth(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAuthSnapshot(): AuthSnapshot {
  if (typeof window === "undefined") return EMPTY;
  if (!started) {
    started = true;
    void startAuth();
  }
  return snapshot;
}

export function getServerAuthSnapshot(): AuthSnapshot {
  return EMPTY;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return "로그인 설정을 찾지 못했습니다.";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  return authMessage(error);
}

export async function signUp(email: string, password: string): Promise<{ error: string | null; confirm: boolean }> {
  const supabase = getSupabase();
  if (!supabase) return { error: "로그인 설정을 찾지 못했습니다.", confirm: false };
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) return { error: authMessage(error), confirm: error.code === "email_not_confirmed" };
  if (!data.session) return { error: null, confirm: true };
  return { error: null, confirm: false };
}

export async function signOut(): Promise<void> {
  const supabase = getSupabase();
  if (supabase) await supabase.auth.signOut();
  clearAccountMemory();
}

function applySession(session: Session | null) {
  const next: AuthSnapshot = session?.user.id
    ? { ready: true, email: session.user.email ?? "", userId: session.user.id }
    : { ready: true, email: "", userId: "" };
  if (snapshot.userId && snapshot.userId !== next.userId) clearAccountMemory();
  if (snapshot.ready === next.ready && snapshot.email === next.email && snapshot.userId === next.userId) return;
  snapshot = next;
  emit();
}

function clearAccountMemory() {
  resetStoredSession();
  resetInspectorMemory();
}

async function startAuth() {
  const supabase = getSupabase();
  if (!supabase) {
    snapshot = { ready: true, email: "", userId: "" };
    emit();
    return;
  }
  const { data } = await supabase.auth.getSession();
  applySession(data.session);
  supabase.auth.onAuthStateChange((_event, session) => {
    applySession(session);
  });
}

function authMessage(error: AuthError): string {
  if (error.code === "email_not_confirmed") return "메일에서 가입 확인을 마친 뒤 로그인해 주세요.";
  if (error.code === "email_address_invalid") return "사용할 수 없는 이메일입니다.";
  if (error.code === "invalid_credentials") return "이메일 또는 비밀번호가 맞지 않습니다.";
  if (error.code === "user_already_exists" || error.message.toLowerCase().includes("already registered")) {
    return "이미 가입한 이메일입니다. 로그인해 주세요.";
  }
  if (error.code === "weak_password") return "비밀번호는 6자 이상이어야 합니다.";
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
  }
  return "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

function emit() {
  for (const listener of listeners) listener();
}
