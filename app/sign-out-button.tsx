"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth/session";

export function SignOutButton() {
  return (
    <Button type="button" variant="ghost" size="sm" onClick={() => void signOut()}>
      <LogOut />
      로그아웃
    </Button>
  );
}
