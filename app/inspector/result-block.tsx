"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { findInlineImages, redactImages } from "@/lib/inspector/images";

export function ResultBlock({ value }: { value: unknown }) {
  const images = findInlineImages(value);
  const text = JSON.stringify(redactImages(value), null, 2);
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
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyError(null);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("복사하지 못했습니다. JSON을 직접 선택해 복사하세요.");
    }
  }

  return (
    <section className="flex flex-col gap-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">응답</h3>
        <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => void copy()}>
          {copied ? <Check /> : <Copy />}
          {copied ? "복사함" : "복사"}
        </Button>
      </div>
      {copyError ? <p className="text-sm text-destructive">{copyError}</p> : null}
      {images.length > 0 ? (
        <div className="flex flex-col gap-3">
          {images.map((src, index) => (
            // The tool result is a data URL, so the image cannot go through the image optimizer.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={index}
              src={src}
              alt="도구가 반환한 이미지"
              className="max-h-[32rem] max-w-full rounded-lg border border-border bg-background object-contain"
            />
          ))}
        </div>
      ) : null}
      <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5 whitespace-pre-wrap">{text}</pre>
    </section>
  );
}
