"use client";

import { Send, Square } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { filterPromptHints, type PromptHint } from "@/lib/chat/hints";
import { cn } from "@/lib/utils";

export function ChatComposer({
  streaming,
  disabled = false,
  onSend,
  onStop,
}: {
  streaming: boolean;
  disabled?: boolean;
  onSend: (text: string) => boolean;
  onStop: () => void;
}) {
  const [value, setValue] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [hintsDismissed, setHintsDismissed] = useState(false);
  const listId = useId();
  const hints = useMemo(() => filterPromptHints(value), [value]);
  const hintsOpen = hints.length > 0 && !hintsDismissed;
  const selectedIndex = hints.length === 0 ? 0 : Math.min(activeIndex, hints.length - 1);

  function applyHint(hint: PromptHint) {
    setValue(hint.text);
    setHintsDismissed(true);
  }

  function submit() {
    if (!value.trim() || streaming || disabled) return;
    const text = value;
    if (onSend(text)) setValue("");
  }

  return (
    <form
      className="border-t border-border bg-background"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-3">
        {hintsOpen ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="프롬프트 힌트"
            className="overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-sm"
          >
            {hints.map((hint, index) => {
              const selected = index === selectedIndex;
              return (
                <li key={hint.command} id={`${listId}-${index}`} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-accent",
                      selected && "bg-accent text-accent-foreground",
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyHint(hint)}
                  >
                    <span className="font-mono text-xs text-muted-foreground">{hint.command}</span>
                    <span>{hint.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor="chat-input">
            메시지
          </label>
          <textarea
            id="chat-input"
            value={value}
            rows={2}
            maxLength={8000}
            placeholder={
              disabled
                ? "새 채팅을 만든 뒤 메시지를 입력하세요."
                : "메시지를 입력하세요. / 를 누르면 프롬프트 힌트가 열립니다."
            }
            disabled={disabled}
            autoComplete="off"
            aria-autocomplete="list"
            aria-controls={hintsOpen ? listId : undefined}
            aria-activedescendant={hintsOpen ? `${listId}-${selectedIndex}` : undefined}
            className="max-h-40 min-h-16 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            onChange={(event) => {
              setValue(event.target.value);
              setActiveIndex(0);
              setHintsDismissed(false);
            }}
            onKeyDown={(event) => {
              if (hintsOpen) {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveIndex((index) => (index + 1) % hints.length);
                  return;
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveIndex((index) => (index - 1 + hints.length) % hints.length);
                  return;
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setHintsDismissed(true);
                  return;
                }
                if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
                  event.preventDefault();
                  const hint = hints[selectedIndex];
                  if (hint) applyHint(hint);
                  return;
                }
              }
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
          />
          {streaming ? (
            <Button type="button" variant="secondary" size="icon-lg" aria-label="응답 중지" onClick={onStop}>
              <Square />
            </Button>
          ) : (
            <Button type="submit" size="icon-lg" aria-label="메시지 보내기" disabled={disabled || !value.trim()}>
              <Send />
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
