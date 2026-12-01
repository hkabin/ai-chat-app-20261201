"use client";

import { Download, Plus, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { serverSummary, statusLabel, transportLabel, type InspectorServer } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";

export function ServerSidebar({
  open,
  servers,
  selectedId,
  onSelect,
  onAdd,
  onImport,
  onExport,
}: {
  open: boolean;
  servers: InspectorServer[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <aside
      id="inspector-servers"
      className={cn(
        "w-72 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        open ? "flex max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20" : "hidden md:flex",
      )}
    >
      <SidebarActions servers={servers} onAdd={onAdd} onImport={onImport} onExport={onExport} />
      <ServerList servers={servers} selectedId={selectedId} onSelect={onSelect} />
    </aside>
  );
}

function SidebarActions({
  servers,
  onAdd,
  onImport,
  onExport,
}: {
  servers: InspectorServer[];
  onAdd: () => void;
  onImport: () => void;
  onExport: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-sidebar-border p-3">
      <h2 className="text-sm font-semibold">서버</h2>
      <div className="grid grid-cols-2 gap-1">
        <Button type="button" size="sm" className="col-span-2 w-full" onClick={onAdd}>
          <Plus />
          서버 추가
        </Button>
        <Button type="button" size="sm" variant="outline" className="w-full" onClick={onImport}>
          <Upload />
          가져오기
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          disabled={servers.length === 0}
          title={servers.length === 0 ? "내보낼 서버가 없습니다." : "설정 내보내기"}
          onClick={onExport}
        >
          <Download />
          내보내기
        </Button>
      </div>
    </div>
  );
}

function ServerList({
  servers,
  selectedId,
  onSelect,
}: {
  servers: InspectorServer[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  let body: ReactNode;
  if (servers.length === 0) {
    body = <p className="px-2 py-3 text-sm text-muted-foreground">서버가 없습니다.</p>;
  } else {
    body = (
      <ul className="flex flex-col gap-1">
        {servers.map((server) => {
          const selected = server.id === selectedId;
          return (
            <li key={server.id}>
              <button
                type="button"
                title={serverSummary(server)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "w-full rounded-lg px-2 py-2 text-left outline-none hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50",
                  selected && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                )}
                onClick={() => onSelect(server.id)}
              >
                <span className="block truncate text-sm">{server.name}</span>
                <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
                  {transportLabel(server.transport)} · {statusLabel(server.status)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <nav aria-label="MCP 서버" className="min-h-0 flex-1 overflow-y-auto p-2">
      {body}
    </nav>
  );
}
