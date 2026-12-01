"use client";

import { Info, PanelLeft, ScanSearch, Server, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useChat } from "@/hooks/use-chat";
import {
  getInspectorMemory,
  getInspectorServerMemory,
  resumeStoredSessions,
  subscribeInspector,
} from "@/lib/inspector/storage";
import { statusLabel } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";
import { ChatComposer } from "./chat-composer";
import { ChatSidebar } from "./chat-sidebar";
import { ChatTimeline } from "./chat-timeline";
import { SignOutButton } from "./sign-out-button";

export function ChatScreen({ model }: { model: string }) {
  const chat = useChat();
  const inspector = useSyncExternalStore(subscribeInspector, getInspectorMemory, getInspectorServerMemory);
  const visibleServers = inspector.servers.filter((server) => server.status !== "disconnected");
  const serverLabel =
    visibleServers.length === 0 ? "서버 없음" : visibleServers.length === 1 ? visibleServers[0].name : `서버 ${visibleServers.length}`;

  useEffect(() => {
    resumeStoredSessions();
  }, []);
  const [panel, setPanel] = useState<"model" | "server" | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const configured = model !== "모델 미설정";
  const activeChat = chat.chats.find((item) => item.id === chat.activeId);

  function toggle(next: "model" | "server") {
    setPanel((current) => (current === next ? null : next));
  }

  function deleteChat(id: string) {
    if (!window.confirm("이 채팅을 삭제할까요?")) return;
    chat.deleteChat(id);
    setSidebarOpen(false);
  }

  function selectChat(id: string) {
    chat.selectChat(id);
    setSidebarOpen(false);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <div className="border-b border-border bg-muted px-4 py-2 text-sm text-muted-foreground">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            대화는 이 계정에 저장됩니다. 서버 목록은 로그인한 사람과 공유됩니다. 공용 PC에서는 비밀번호나 개인정보를
            남기지 마세요.
          </span>
        </p>
        {chat.storageError ? (
          <p className="mt-1 text-destructive">대화를 저장하지 못했습니다.</p>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1">
        <ChatSidebar
          chats={chat.chats}
          activeId={chat.activeId}
          open={sidebarOpen}
          onSelect={selectChat}
          onCreate={() => {
            chat.createChat();
            setSidebarOpen(false);
          }}
          onRename={chat.renameChat}
          onDelete={deleteChat}
        />
        {sidebarOpen ? (
          <button
            type="button"
            className="absolute inset-0 z-10 bg-foreground/20 md:hidden"
            aria-label="채팅 목록 닫기"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-border">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2 px-4 py-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="md:hidden"
                aria-expanded={sidebarOpen}
                aria-controls="chat-list"
                aria-label={sidebarOpen ? "채팅 목록 닫기" : "채팅 목록 열기"}
                onClick={() => setSidebarOpen((open) => !open)}
              >
                <PanelLeft />
              </Button>
              <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
                {activeChat?.title ?? "채팅"}
              </h1>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={panel === "model"}
                  onClick={() => toggle("model")}
                >
                  <Sparkles />
                  <span className="max-w-36 truncate sm:max-w-56">{model}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={panel === "server"}
                  onClick={() => toggle("server")}
                >
                  <Server />
                  <span className="max-w-36 truncate">{serverLabel}</span>
                </Button>
                <Link href="/inspector" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  <ScanSearch />
                  Inspector
                </Link>
                <SignOutButton />
              </div>
            </div>
            {panel === "model" ? (
              <p className="mx-auto max-w-3xl px-4 pb-3 text-sm text-muted-foreground">
                {configured
                  ? `이 대화는 서버에 설정된 모델을 사용합니다. 현재 모델: ${model}`
                  : "서버에 모델이 설정되지 않았습니다."}
              </p>
            ) : null}
            {panel === "server" ? (
              <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 pb-3 text-sm text-muted-foreground">
                {visibleServers.length === 0 ? (
                  <p>연결된 MCP 서버가 없습니다. Inspector에서 연결하면 이 대화에서 그 서버의 Tools를 사용할 수 있습니다.</p>
                ) : (
                  <>
                    <p>연결된 서버의 Tools를 이 대화에서 사용할 수 있습니다.</p>
                    <ul className="flex flex-col gap-1">
                      {visibleServers.map((server) => (
                        <li key={server.id}>
                          {server.name} · {statusLabel(server.status)}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <Link href="/inspector" className="w-fit font-medium text-foreground underline-offset-4 hover:underline">
                  MCP Inspector 열기
                </Link>
              </div>
            ) : null}
          </header>
          <ChatTimeline
            messages={chat.messages}
            hydrated={chat.hydrated}
            hasChat={Boolean(chat.activeId)}
            streaming={chat.streaming}
            onRetry={chat.retry}
          />
          <ChatComposer
            key={chat.activeId || "none"}
            streaming={chat.streaming}
            disabled={!chat.activeId || !inspector.hydrated}
            onSend={chat.send}
            onStop={chat.stop}
          />
        </div>
      </div>
    </div>
  );
}
