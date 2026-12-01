"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ToolField } from "@/lib/inspector/types";

export function ArgumentFields({
  fields,
  values,
  onChange,
}: {
  fields: ToolField[];
  values: Record<string, string>;
  onChange: (name: string, value: string) => void;
}) {
  const baseId = useId();
  if (fields.length === 0) {
    return <p className="text-sm text-muted-foreground">인수가 없습니다.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {fields.map((field) => {
        const id = `${baseId}-${field.name}`;
        const value = values[field.name] ?? "";
        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Label htmlFor={id}>{field.name}</Label>
              {field.required ? <span className="text-xs text-muted-foreground">필수</span> : null}
            </div>
            {field.type === "boolean" ? (
              <label htmlFor={id} className="flex w-fit items-center gap-2 text-sm">
                <input
                  id={id}
                  type="checkbox"
                  className="size-4 accent-foreground"
                  checked={value === "true"}
                  onChange={(event) => onChange(field.name, event.target.checked ? "true" : "false")}
                />
                <span className="font-mono text-xs">{value === "true" ? "true" : "false"}</span>
              </label>
            ) : field.type === "json" || field.name === "contents" || field.name === "code" || field.name === "text" ? (
              <Textarea
                id={id}
                value={value}
                className="field-sizing-fixed min-h-24 font-mono"
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            ) : (
              <Input
                id={id}
                value={value}
                inputMode={field.type === "number" ? "decimal" : "text"}
                className={field.type === "number" ? undefined : "font-mono"}
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            )}
            <p className="text-xs text-muted-foreground">{field.description}</p>
          </div>
        );
      })}
    </div>
  );
}
