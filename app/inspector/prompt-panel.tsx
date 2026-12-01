"use client";

import { Loader2, Play } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { getInspectorPrompt } from "@/lib/inspector/api";
import { collectArguments, emptyValues, promptFields } from "@/lib/inspector/arguments";
import type { PromptSpec } from "@/lib/inspector/types";
import { ArgumentFields } from "./argument-fields";
import { CapabilityList, CapabilitySplit } from "./capability-list";
import { ResultBlock } from "./result-block";

const emptyPrompt: PromptSpec = { name: "", description: "", arguments: [] };

export function PromptPanel({
  serverId,
  prompts,
  onSessionLost,
}: {
  serverId: string;
  prompts: PromptSpec[];
  onSessionLost: (message: string) => void;
}) {
  const [selectedName, setSelectedName] = useState(prompts[0]?.name ?? "");
  const selected = prompts.find((prompt) => prompt.name === selectedName) ?? prompts[0];
  const [values, setValues] = useState(() => emptyValues(promptFields(selected ?? emptyPrompt)));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const requestId = useRef(0);

  function select(name: string) {
    const prompt = prompts.find((item) => item.name === name);
    requestId.current += 1;
    setSelectedName(name);
    setValues(emptyValues(promptFields(prompt ?? emptyPrompt)));
    setError(null);
    setResult(null);
    setPending(false);
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    if (!selected || pending) return;
    const fields = promptFields(selected);
    const parsed = collectArguments(fields, values);
    if (!parsed.ok) {
      setError(parsed.message);
      setResult(null);
      return;
    }
    const args: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.args)) {
      if (typeof value === "string") args[key] = value;
    }
    const current = requestId.current + 1;
    requestId.current = current;
    setPending(true);
    setError(null);
    const response = await getInspectorPrompt(serverId, selected.name, args);
    if (requestId.current !== current) return;
    setPending(false);
    if (!response.ok) {
      setResult(null);
      if (response.status === 404) onSessionLost(response.message);
      else setError(response.message);
      return;
    }
    setResult(response.result);
  }

  const messages = promptMessages(result);

  return (
    <CapabilitySplit
      list={
        <CapabilityList
          label="Prompts"
          empty="프롬프트가 없습니다."
          selectedKey={selected?.name ?? ""}
          onSelect={select}
          items={prompts.map((prompt) => ({
            key: prompt.name,
            title: prompt.name,
            meta: prompt.description,
          }))}
        />
      }
    >
      {selected ? (
        <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void run(event)}>
          <div>
            <h3 className="font-mono text-sm font-medium">{selected.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{selected.description}</p>
          </div>
          <ArgumentFields
            fields={promptFields(selected)}
            values={values}
            onChange={(name, value) => {
              setValues((current) => ({ ...current, [name]: value }));
              setError(null);
            }}
          />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col items-start gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Play />}
              {pending ? "실행 중" : "프롬프트 실행"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {pending ? "서버에 요청하는 중입니다." : "실행하면 이 서버가 만든 메시지가 표시됩니다."}
            </p>
          </div>
          {result ? (
            <div className="flex flex-col gap-4">
              {messages.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {messages.map((message) => (
                    <div key={message.key} className="rounded-lg bg-muted px-3 py-2">
                      <p className="text-xs font-medium text-muted-foreground">{message.role}</p>
                      <p className="mt-1 text-sm whitespace-pre-wrap">{message.text}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              <ResultBlock value={result} />
            </div>
          ) : null}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">프롬프트를 선택하세요.</p>
      )}
    </CapabilitySplit>
  );
}

function promptMessages(result: unknown): { key: string; role: string; text: string }[] {
  if (!isRecord(result) || !Array.isArray(result.messages)) return [];
  return result.messages.map((message, index) => {
    const record = isRecord(message) ? message : {};
    const role = typeof record.role === "string" ? record.role : "message";
    return { key: `${role}-${index}`, role, text: messageText(record.content) };
  });
}

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((item) => messageText(item)).filter(Boolean).join("\n");
  if (isRecord(content) && typeof content.text === "string") return content.text;
  if (isRecord(content) && typeof content.type === "string") return `[${content.type}]`;
  try {
    return JSON.stringify(content);
  } catch {
    return "";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
