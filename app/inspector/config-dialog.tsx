"use client";

import { Check, Copy, Download } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { EXAMPLE_MCP_CONFIG } from "@/lib/inspector/config";

export function ImportDialog({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (text: string) => string | null;
}) {
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = onImport(text);
    if (message) {
      setError(message);
      return;
    }
    onOpenChange(false);
  }

  async function readFile(file: File) {
    try {
      setText(await file.text());
      setError(null);
    } catch {
      setError("파일을 읽지 못했습니다.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader className="pr-8">
          <DialogTitle>설정 가져오기</DialogTitle>
          <DialogDescription>
            mcpServers JSON을 붙여 넣으면 현재 목록을 바꿉니다. command, args, env, url, headers만 반영되고 연결은
            해제됩니다.
          </DialogDescription>
        </DialogHeader>
        <form id={formId} className="contents" noValidate onSubmit={submit}>
          <div className="flex max-h-[min(28rem,calc(100dvh-12rem))] flex-col gap-3 overflow-y-auto">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              파일 선택
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setText(EXAMPLE_MCP_CONFIG);
                setError(null);
              }}
            >
              예시 채우기
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void readFile(file);
              }}
            />
          </div>
          <Textarea
            aria-label="MCP 설정 JSON"
            value={text}
            spellCheck={false}
            autoFocus
            placeholder='{"mcpServers": { }}'
            className="field-sizing-fixed h-64 font-mono"
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
          />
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
            <Button type="submit">가져오기</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExportDialog({
  open,
  json,
  serverCount,
  onOpenChange,
}: {
  open: boolean;
  json: string;
  serverCount: number;
  onOpenChange: (open: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setCopyError(null);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("복사하지 못했습니다. JSON을 직접 선택해 복사하세요.");
    }
  }

  function download() {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "mcp.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader className="pr-8">
          <DialogTitle>설정 내보내기</DialogTitle>
          <DialogDescription>
            서버 {serverCount}개의 mcpServers JSON입니다. 환경 변수와 헤더에 비밀값이 들어 있지 않은지 확인하세요.
          </DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[min(28rem,calc(100dvh-12rem))] flex-col gap-3 overflow-y-auto">
          <Textarea aria-label="내보낼 MCP 설정 JSON" readOnly value={json} spellCheck={false} className="field-sizing-fixed h-64 font-mono" />
          {copyError ? <p className="text-sm text-destructive">{copyError}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            닫기
          </Button>
          <Button type="button" variant="outline" onClick={() => void copy()}>
            {copied ? <Check /> : <Copy />}
            {copied ? "복사함" : "복사"}
          </Button>
          <Button type="button" onClick={download}>
            <Download />
            파일로 저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
