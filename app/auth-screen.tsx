"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp } from "@/lib/auth/session";

export function AuthScreen() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setPending(true);
    try {
      if (mode === "signup") {
        const result = await signUp(email.trim(), password);
        if (result.error) setError(result.error);
        else if (result.confirm) {
          setNotice("가입 메일을 보냈습니다. 메일의 확인 링크를 누른 뒤 로그인해 주세요.");
        }
        return;
      }
      const message = await signIn(email.trim(), password);
      if (message) setError(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-background px-4 text-foreground">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6"
      >
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">{mode === "login" ? "로그인" : "가입"}</h1>
          <p className="text-sm text-muted-foreground">이메일로 가입한 뒤에 채팅을 사용할 수 있습니다.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="auth-email">이메일</Label>
          <Input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="auth-password">비밀번호</Label>
          <Input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={6}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "처리 중" : mode === "login" ? "로그인" : "가입"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => {
            setMode((current) => (current === "login" ? "signup" : "login"));
            setError("");
            setNotice("");
          }}
        >
          {mode === "login" ? "계정이 없으면 가입" : "이미 계정이 있으면 로그인"}
        </Button>
      </form>
    </main>
  );
}
