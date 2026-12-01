"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getAuthSnapshot, getServerAuthSnapshot, subscribeAuth } from "@/lib/auth/session";
import { openStoredSession } from "@/lib/chat/session";
import { openInspectorMemory } from "@/lib/inspector/storage";
import { AuthScreen } from "./auth-screen";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const auth = useSyncExternalStore(subscribeAuth, getAuthSnapshot, getServerAuthSnapshot);

  useEffect(() => {
    if (!auth.userId) return;
    openStoredSession();
    openInspectorMemory();
  }, [auth.userId]);

  const signedIn = auth.ready && Boolean(auth.userId);

  return (
    <>
      {signedIn ? null : (
        <div className="absolute inset-0 z-20 flex flex-col bg-background">
          {auth.ready ? (
            <AuthScreen />
          ) : (
            <p className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              계정을 확인하는 중입니다.
            </p>
          )}
        </div>
      )}
      <div className={signedIn ? "flex min-h-0 flex-1 flex-col" : "hidden"} inert={signedIn ? undefined : true}>
        {children}
      </div>
    </>
  );
}
