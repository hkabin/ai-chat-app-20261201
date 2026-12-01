"use client";

import { ArrowLeft, Info, PanelLeft, Plus, Server, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { closeAllInspectorServers, closeInspectorServer, connectInspectorServer } from "@/lib/inspector/api";
import { fromMcpConfig, toMcpConfig } from "@/lib/inspector/config";
import { createDraft, serverToDraft, validateDraft } from "@/lib/inspector/form";
import {
  getInspectorMemory,
  getInspectorServerMemory,
  inspectorToken,
  nextInspectorToken,
  resumeStoredSessions,
  subscribeInspector,
  updateInspectorMemory,
} from "@/lib/inspector/storage";
import type { InspectorServer, ServerDraft } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";
import { SignOutButton } from "../sign-out-button";
import { ExportDialog, ImportDialog } from "./config-dialog";
import { ServerDetail } from "./server-detail";
import { ServerDialog } from "./server-dialog";
import { ServerSidebar } from "./server-sidebar";

type EditorState = {
  key: string;
  mode: "add" | "edit";
  initial: ServerDraft;
  wasConnected: boolean;
};

export function InspectorScreen() {
  const snapshot = useSyncExternalStore(subscribeInspector, getInspectorMemory, getInspectorServerMemory);
  const { servers, selectedId } = snapshot;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [importKey, setImportKey] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [exportKey, setExportKey] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    resumeStoredSessions();
  }, []);

  const selected = servers.find((server) => server.id === selectedId) ?? null;

  function selectServer(id: string) {
    updateInspectorMemory((current) => ({ ...current, selectedId: id }));
    setSidebarOpen(false);
  }

  function openAdd() {
    setEditor({
      key: crypto.randomUUID(),
      mode: "add",
      initial: createDraft(),
      wasConnected: false,
    });
    setEditorOpen(true);
    setSidebarOpen(false);
  }

  function openEdit(server: InspectorServer) {
    setEditor({
      key: crypto.randomUUID(),
      mode: "edit",
      initial: serverToDraft(server),
      wasConnected: server.status === "connected",
    });
    setEditorOpen(true);
  }

  function saveServer(draft: ServerDraft): string | null {
    const others = servers.filter((server) => server.id !== draft.id).map((server) => server.name);
    const result = validateDraft(draft, others);
    if ("error" in result) return result.error;
    nextInspectorToken(result.server.id);
    void closeInspectorServer(result.server.id);
    updateInspectorMemory((current) => {
      const index = current.servers.findIndex((server) => server.id === result.server.id);
      const next = current.servers.slice();
      if (index === -1) next.push(result.server);
      else next[index] = result.server;
      return { servers: next, selectedId: result.server.id };
    });
    setSidebarOpen(false);
    return null;
  }

  function deleteServer(id: string) {
    if (!window.confirm("이 서버를 삭제할까요?")) return;
    nextInspectorToken(id);
    void closeInspectorServer(id);
    updateInspectorMemory((current) => {
      const remaining = current.servers.filter((server) => server.id !== id);
      return {
        servers: remaining,
        selectedId: current.selectedId === id ? (remaining[0]?.id ?? null) : current.selectedId,
      };
    });
    if (editor?.initial.id === id) setEditorOpen(false);
  }

  async function connectServer(id: string) {
    const server = servers.find((item) => item.id === id);
    if (!server || server.status === "connecting") return;
    const token = nextInspectorToken(id);
    updateInspectorMemory((current) => ({
      ...current,
      servers: current.servers.map((item) =>
        item.id === id ? { ...item, status: "connecting", catalog: null, error: null } : item,
      ),
    }));
    const result = await connectInspectorServer(server);
    if (inspectorToken(id) !== token) return;
    updateInspectorMemory((current) => ({
      ...current,
      servers: current.servers.map((item) => {
        if (item.id !== id || item.status !== "connecting") return item;
        if (!result.ok) return { ...item, status: "disconnected", catalog: null, error: result.message };
        return { ...item, status: "connected", catalog: result.catalog, error: null };
      }),
    }));
  }

  function disconnectServer(id: string) {
    nextInspectorToken(id);
    void closeInspectorServer(id);
    updateInspectorMemory((current) => ({
      ...current,
      servers: current.servers.map((server) =>
        server.id === id ? { ...server, status: "disconnected", catalog: null, error: null } : server,
      ),
    }));
  }

  function loseSession(id: string, message: string) {
    nextInspectorToken(id);
    void closeInspectorServer(id);
    updateInspectorMemory((current) => ({
      ...current,
      servers: current.servers.map((server) =>
        server.id === id ? { ...server, status: "disconnected", catalog: null, error: message } : server,
      ),
    }));
  }

  function importConfig(text: string): string | null {
    const result = fromMcpConfig(text);
    if ("error" in result) return result.error;
    for (const server of servers) nextInspectorToken(server.id);
    void closeAllInspectorServers();
    updateInspectorMemory(() => ({
      servers: result.servers,
      selectedId: result.servers[0]?.id ?? null,
    }));
    setSidebarOpen(false);
    setEditorOpen(false);
    return null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-expanded={sidebarOpen}
          aria-controls="inspector-servers"
          aria-label={sidebarOpen ? "서버 목록 닫기" : "서버 목록 열기"}
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <PanelLeft />
        </Button>
        <h1 className="text-base font-semibold">MCP Inspector</h1>
        <div className="ml-auto flex items-center gap-1">
          <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            <ArrowLeft />
            채팅
          </Link>
          <SignOutButton />
        </div>
      </header>
      <div className="border-b border-border bg-muted px-4 py-2 text-sm text-muted-foreground">
        <p className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            서버 목록은 로그인한 사람과 공유됩니다. CLOUDFLARE_ACCOUNT_ID와 CLOUDFLARE_API_TOKEN은 이 브라우저에만
            남고, 다른 환경 변수와 헤더 값은 저장하지 않습니다. 공용 PC에서는 명령, URL, 토큰, 개인정보를 입력하지
            마세요.
          </span>
        </p>
        {!snapshot.hydrated ? <p className="mt-1">서버 목록을 불러오는 중입니다.</p> : null}
        {snapshot.storageError ? (
          <p className="mt-1 text-destructive">서버 목록을 저장하지 못했습니다.</p>
        ) : null}
      </div>
      <div className="relative flex min-h-0 flex-1">
        <ServerSidebar
          open={sidebarOpen}
          servers={servers}
          selectedId={selectedId}
          onSelect={selectServer}
          onAdd={openAdd}
          onImport={() => {
            setImportKey((value) => value + 1);
            setImportOpen(true);
            setSidebarOpen(false);
          }}
          onExport={() => {
            setExportKey((value) => value + 1);
            setExportOpen(true);
            setSidebarOpen(false);
          }}
        />
        {sidebarOpen ? (
          <button
            type="button"
            className="absolute inset-0 z-10 bg-foreground/20 md:hidden"
            aria-label="서버 목록 닫기"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <ServerDetail
              server={selected}
              onConnect={connectServer}
              onDisconnect={disconnectServer}
              onEdit={openEdit}
              onDelete={deleteServer}
              onSessionLost={loseSession}
            />
          ) : (
            <EmptyState onAdd={openAdd} onImport={() => {
              setImportKey((value) => value + 1);
              setImportOpen(true);
            }} />
          )}
        </div>
      </div>
      {editor ? (
        <ServerDialog
          key={editor.key}
          open={editorOpen}
          mode={editor.mode}
          initial={editor.initial}
          wasConnected={editor.wasConnected}
          onOpenChange={setEditorOpen}
          onSubmit={saveServer}
        />
      ) : null}
      <ImportDialog key={`import-${importKey}`} open={importOpen} onOpenChange={setImportOpen} onImport={importConfig} />
      <ExportDialog
        key={`export-${exportKey}`}
        open={exportOpen}
        json={toMcpConfig(servers)}
        serverCount={servers.length}
        onOpenChange={setExportOpen}
      />
    </div>
  );
}

function EmptyState({ onAdd, onImport }: { onAdd: () => void; onImport: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted">
        <Server className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">MCP 서버를 추가하세요</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        STDIO 또는 Streamable HTTP 서버를 추가한 뒤 연결하면 Tools, Resources, Prompts를 시험할 수 있습니다.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={onAdd}>
          <Plus />
          서버 추가
        </Button>
        <Button type="button" variant="outline" onClick={onImport}>
          <Upload />
          가져오기
        </Button>
      </div>
    </div>
  );
}
