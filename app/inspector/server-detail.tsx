"use client";

import { FolderOpen, Loader2, MessageSquare, Pencil, Plug, Trash2, Unplug, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { serverSummary, statusLabel, transportLabel, type InspectorServer } from "@/lib/inspector/types";
import { PromptPanel } from "./prompt-panel";
import { ResourcePanel } from "./resource-panel";
import { ToolPanel } from "./tool-panel";

export function ServerDetail({
  server,
  onConnect,
  onDisconnect,
  onEdit,
  onDelete,
  onSessionLost,
}: {
  server: InspectorServer;
  onConnect: (id: string) => void;
  onDisconnect: (id: string) => void;
  onEdit: (server: InspectorServer) => void;
  onDelete: (id: string) => void;
  onSessionLost: (id: string, message: string) => void;
}) {
  const connecting = server.status === "connecting";
  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-busy={connecting}>
      <header className="flex flex-wrap items-start gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold">{server.name}</h2>
            <Badge variant="outline">{transportLabel(server.transport)}</Badge>
            <Badge variant={server.status === "connected" ? "default" : connecting ? "secondary" : "outline"}>
              {statusLabel(server.status)}
            </Badge>
          </div>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={serverSummary(server)}>
            {serverSummary(server)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {server.status === "connected" ? (
            <Button type="button" variant="outline" onClick={() => onDisconnect(server.id)}>
              <Unplug />
              연결 해제
            </Button>
          ) : (
            <Button type="button" disabled={connecting} onClick={() => onConnect(server.id)}>
              {connecting ? <Loader2 className="animate-spin" /> : <Plug />}
              {connecting ? "연결 중" : "연결"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onEdit(server)}>
            <Pencil />
            편집
          </Button>
          <Button type="button" variant="destructive" onClick={() => onDelete(server.id)}>
            <Trash2 />
            삭제
          </Button>
        </div>
      </header>
      {server.status === "connected" && server.catalog ? (
        <Tabs key={server.id} defaultValue="tools" className="min-h-0 flex-1 gap-0">
          <div className="overflow-x-auto border-b border-border px-4 py-2">
            <p className="mb-2 text-xs text-muted-foreground">이 서버가 알려 준 목록입니다.</p>
            <TabsList>
              <TabsTrigger value="tools">
                <Wrench />
                Tools
              </TabsTrigger>
              <TabsTrigger value="resources">
                <FolderOpen />
                Resources
              </TabsTrigger>
              <TabsTrigger value="prompts">
                <MessageSquare />
                Prompts
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="tools" className="flex min-h-0 flex-col">
            <ToolPanel
              serverId={server.id}
              tools={server.catalog.tools}
              onSessionLost={(message) => onSessionLost(server.id, message)}
            />
          </TabsContent>
          <TabsContent value="resources" className="flex min-h-0 flex-col">
            <ResourcePanel
              serverId={server.id}
              resources={server.catalog.resources}
              onSessionLost={(message) => onSessionLost(server.id, message)}
            />
          </TabsContent>
          <TabsContent value="prompts" className="flex min-h-0 flex-col">
            <PromptPanel
              serverId={server.id}
              prompts={server.catalog.prompts}
              onSessionLost={(message) => onSessionLost(server.id, message)}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <Plug className="size-8 text-muted-foreground" />
          <p className="max-w-md text-sm text-muted-foreground">
            {connecting
              ? "서버에 연결하고 목록을 가져오는 중입니다."
              : "연결하면 이 서버의 Tools, Resources, Prompts가 표시됩니다."}
          </p>
          {server.error ? (
            <p role="alert" className="max-w-md text-sm text-destructive">
              {server.error}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
