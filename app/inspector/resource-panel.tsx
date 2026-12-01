"use client";

import { Loader2, Play } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { readInspectorResource } from "@/lib/inspector/api";
import type { ResourceSpec } from "@/lib/inspector/types";
import { CapabilityList, CapabilitySplit } from "./capability-list";
import { ResultBlock } from "./result-block";

export function ResourcePanel({
  serverId,
  resources,
  onSessionLost,
}: {
  serverId: string;
  resources: ResourceSpec[];
  onSessionLost: (message: string) => void;
}) {
  const [selectedUri, setSelectedUri] = useState(resources[0]?.uri ?? "");
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const requestId = useRef(0);
  const selected = resources.find((resource) => resource.uri === selectedUri) ?? resources[0];

  function select(uri: string) {
    requestId.current += 1;
    setSelectedUri(uri);
    setResult(null);
    setError(null);
    setPending(false);
  }

  async function read() {
    if (!selected || pending) return;
    const current = requestId.current + 1;
    requestId.current = current;
    setPending(true);
    setError(null);
    const response = await readInspectorResource(serverId, selected.uri);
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

  return (
    <CapabilitySplit
      list={
        <CapabilityList
          label="Resources"
          empty="리소스가 없습니다."
          selectedKey={selected?.uri ?? ""}
          onSelect={select}
          items={resources.map((resource) => ({
            key: resource.uri,
            title: resource.name,
            meta: resource.uri,
          }))}
        />
      }
    >
      {selected ? (
        <div className="flex flex-col gap-4">
          <div>
            <h3 className="text-sm font-medium">{selected.name}</h3>
            <p className="mt-1 font-mono text-xs break-all text-muted-foreground">{selected.uri}</p>
            {selected.description ? (
              <p className="mt-2 text-sm text-muted-foreground">{selected.description}</p>
            ) : null}
            {selected.mimeType ? <p className="mt-2 text-xs text-muted-foreground">{selected.mimeType}</p> : null}
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col items-start gap-2">
            <Button type="button" disabled={pending} onClick={() => void read()}>
              {pending ? <Loader2 className="animate-spin" /> : <Play />}
              {pending ? "읽는 중" : "읽기"}
            </Button>
            <p className="text-xs text-muted-foreground">
              {pending ? "서버에 요청하는 중입니다." : "읽으면 이 서버의 리소스 본문이 표시됩니다."}
            </p>
          </div>
          {result ? <ResultBlock value={result} /> : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">리소스를 선택하세요.</p>
      )}
    </CapabilitySplit>
  );
}
