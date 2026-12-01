"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_TITLE_LENGTH = 60;

export function ChatSidebar({
  chats,
  activeId,
  open,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: {
  chats: { id: string; title: string }[];
  activeId: string;
  open: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const skipSave = useRef(false);
  return (
    <aside
      id="chat-list"
      className={cn(
        "w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        open ? "flex max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-20" : "hidden md:flex",
      )}
    >
      <div className="flex items-center gap-2 border-b border-sidebar-border px-3 py-3">
        <h2 className="text-sm font-semibold">채팅</h2>
        <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={onCreate}>
          <Plus />
          새 채팅
        </Button>
      </div>
      <nav aria-label="채팅 목록" className="min-h-0 flex-1 overflow-y-auto p-2">
        {chats.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">채팅이 없습니다.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {chats.map((chat) => {
              const selected = chat.id === activeId;
              if (editingId === chat.id) {
                return (
                  <li key={chat.id}>
                    <input
                      aria-label="채팅 제목"
                      className="w-full rounded-lg border border-ring bg-background px-2 py-2 text-sm leading-5 text-foreground outline-none"
                      value={draft}
                      maxLength={MAX_TITLE_LENGTH}
                      autoFocus
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => {
                        if (skipSave.current) {
                          skipSave.current = false;
                          return;
                        }
                        onRename(chat.id, draft);
                        setEditingId(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          event.currentTarget.blur();
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          skipSave.current = true;
                          setEditingId(null);
                        }
                      }}
                    />
                  </li>
                );
              }
              return (
                <li key={chat.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className={cn(
                      "min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-sm leading-5 break-words whitespace-normal line-clamp-4 hover:bg-sidebar-accent",
                      selected && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                    )}
                    title={chat.title}
                    aria-current={selected ? "page" : undefined}
                    onClick={() => onSelect(chat.id)}
                  >
                    {chat.title}
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${chat.title} 제목 수정`}
                    onClick={() => {
                      setDraft(chat.title);
                      setEditingId(chat.id);
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`${chat.title} 삭제`}
                    onClick={() => onDelete(chat.id)}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </aside>
  );
}
