"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createKeyValue } from "@/lib/inspector/form";
import { transportLabel, type KeyValue, type ServerDraft, type TransportKind } from "@/lib/inspector/types";
import { cn } from "@/lib/utils";

export function ServerDialog({
  open,
  mode,
  initial,
  wasConnected,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  mode: "add" | "edit";
  initial: ServerDraft;
  wasConnected: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (draft: ServerDraft) => string | null;
}) {
  const formId = useId();
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function update(next: ServerDraft) {
    setDraft(next);
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = onSubmit(draft);
    if (message) {
      setError(message);
      return;
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>{mode === "add" ? "서버 추가" : "서버 편집"}</DialogTitle>
          <DialogDescription>
            STDIO는 로컬 명령으로 연결하고, Streamable HTTP는 URL로 연결합니다.
            {wasConnected ? " 저장하면 연결이 해제됩니다." : ""}
          </DialogDescription>
        </DialogHeader>
        <form id={formId} className="contents" noValidate onSubmit={submit}>
          <div className="flex max-h-[min(28rem,calc(100dvh-12rem))] flex-col gap-4 overflow-y-auto">
          <Field label="이름" htmlFor={`${formId}-name`} hint="설정 파일의 서버 이름으로 쓰입니다.">
            <Input
              id={`${formId}-name`}
              value={draft.name}
              autoFocus
              autoComplete="off"
              onChange={(event) => update({ ...draft, name: event.target.value })}
            />
          </Field>
          <TransportSwitch
            value={draft.transport}
            onChange={(transport) => update({ ...draft, transport })}
          />
          {draft.transport === "stdio" ? (
            <>
              <Field label="명령" htmlFor={`${formId}-command`} hint="실행 파일 또는 명령 이름">
                <Input
                  id={`${formId}-command`}
                  value={draft.command}
                  className="font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="npx"
                  onChange={(event) => update({ ...draft, command: event.target.value })}
                />
              </Field>
              <Field label="인수" htmlFor={`${formId}-args`} hint="한 줄에 인수 하나">
                <Textarea
                  id={`${formId}-args`}
                  value={draft.argsText}
                  className="field-sizing-fixed min-h-20 font-mono"
                  spellCheck={false}
                  placeholder={"-y\n@modelcontextprotocol/server-filesystem"}
                  onChange={(event) => update({ ...draft, argsText: event.target.value })}
                />
              </Field>
              <KeyValueFields
                label="환경 변수"
                hint="CLOUDFLARE_ACCOUNT_ID와 CLOUDFLARE_API_TOKEN만 이 브라우저에 저장됩니다."
                rows={draft.env}
                onChange={(env) => update({ ...draft, env })}
              />
            </>
          ) : (
            <>
              <Field label="URL" htmlFor={`${formId}-url`} hint="Streamable HTTP 엔드포인트">
                <Input
                  id={`${formId}-url`}
                  value={draft.url}
                  className="font-mono"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="http://127.0.0.1:3001/mcp"
                  onChange={(event) => update({ ...draft, url: event.target.value })}
                />
              </Field>
              <KeyValueFields
                label="헤더"
                hint="토큰이 들어갈 수 있습니다. 이 화면은 값을 저장하지 않습니다."
                rows={draft.headers}
                onChange={(headers) => update({ ...draft, headers })}
              />
            </>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button type="submit">저장</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransportSwitch({
  value,
  onChange,
}: {
  value: TransportKind;
  onChange: (transport: TransportKind) => void;
}) {
  const options: TransportKind[] = ["stdio", "http"];
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">전송 방식</span>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="전송 방식">
        {options.map((transport) => {
          const selected = value === transport;
          return (
            <button
              key={transport}
              type="button"
              aria-pressed={selected}
              className={cn(
                "rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                selected ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground",
              )}
              onClick={() => onChange(transport)}
            >
              {transportLabel(transport)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function KeyValueFields({
  label,
  hint,
  rows,
  onChange,
}: {
  label: string;
  hint: string;
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{label}</legend>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {rows.map((row, index) => (
        <div key={row.id} className="flex items-center gap-2">
          <Input
            aria-label={`${label} ${index + 1} 이름`}
            value={row.key}
            className="min-w-0 font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder="이름"
            onChange={(event) => onChange(replaceRow(rows, row.id, { key: event.target.value }))}
          />
          <Input
            aria-label={`${label} ${index + 1} 값`}
            value={row.value}
            className="min-w-0 font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder="값"
            onChange={(event) => onChange(replaceRow(rows, row.id, { value: event.target.value }))}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`${label} ${index + 1} 삭제`}
            onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => onChange([...rows, createKeyValue()])}
      >
        <Plus />
        추가
      </Button>
    </fieldset>
  );
}

function replaceRow(rows: KeyValue[], id: string, patch: Partial<KeyValue>): KeyValue[] {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}
