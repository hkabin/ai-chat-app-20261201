"use client";

import { Loader2, Play } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { callInspectorTool } from "@/lib/inspector/api";
import { collectArguments, emptyValues } from "@/lib/inspector/arguments";
import type { ToolSpec } from "@/lib/inspector/types";
import { ArgumentFields } from "./argument-fields";
import { CapabilityList, CapabilitySplit } from "./capability-list";
import { ResultBlock } from "./result-block";

export function ToolPanel({
  serverId,
  tools,
  onSessionLost,
}: {
  serverId: string;
  tools: ToolSpec[];
  onSessionLost: (message: string) => void;
}) {
  const [selectedName, setSelectedName] = useState(tools[0]?.name ?? "");
  const selected = tools.find((tool) => tool.name === selectedName) ?? tools[0];
  const [values, setValues] = useState(() => emptyValues(selected?.fields ?? []));
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const requestId = useRef(0);

  function select(name: string) {
    const tool = tools.find((item) => item.name === name);
    requestId.current += 1;
    setSelectedName(name);
    setValues(emptyValues(tool?.fields ?? []));
    setError(null);
    setResult(null);
    setPending(false);
  }

  async function run(event: FormEvent) {
    event.preventDefault();
    if (!selected || pending) return;
    const parsed = collectArguments(selected.fields, values);
    if (!parsed.ok) {
      setError(parsed.message);
      setResult(null);
      return;
    }
    const current = requestId.current + 1;
    requestId.current = current;
    setPending(true);
    setError(null);
    const response = await callInspectorTool(serverId, selected.name, parsed.args);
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

  const toolFailed = isRecord(result) && result.isError === true;

  return (
    <CapabilitySplit
      list={
        <CapabilityList
          label="Tools"
          empty="도구가 없습니다."
          selectedKey={selected?.name ?? ""}
          onSelect={select}
          items={tools.map((tool) => ({ key: tool.name, title: tool.name, meta: tool.description }))}
        />
      }
    >
      {selected ? (
        <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void run(event)}>
          <div>
            <h3 className="font-mono text-sm font-medium">{selected.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{selected.description}</p>
          </div>
          <details className="rounded-lg border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium">inputSchema</summary>
            <pre className="mt-2 overflow-x-auto font-mono text-xs leading-5">
              {JSON.stringify(selected.inputSchema, null, 2)}
            </pre>
          </details>
          <ArgumentFields
            fields={selected.fields}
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
              {pending ? "실행 중" : "실행"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {pending ? "서버에 요청하는 중입니다." : "실행하면 이 서버의 응답이 표시됩니다."}
            </p>
          </div>
          {toolFailed ? <p className="text-sm text-destructive">도구가 오류를 반환했습니다.</p> : null}
          {result ? <ResultBlock value={result} /> : null}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">도구를 선택하세요.</p>
      )}
    </CapabilitySplit>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
