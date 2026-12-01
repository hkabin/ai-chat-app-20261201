"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function CapabilitySplit({ list, children }: { list: ReactNode; children: ReactNode }) {
  return (
    <div className="grid h-full min-h-0 md:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="max-h-56 overflow-y-auto border-b border-border md:max-h-none md:border-r md:border-b-0">{list}</div>
      <div className="min-h-0 overflow-y-auto p-4">{children}</div>
    </div>
  );
}

export function CapabilityList({
  label,
  empty,
  items,
  selectedKey,
  onSelect,
}: {
  label: string;
  empty: string;
  items: { key: string; title: string; meta: string }[];
  selectedKey: string;
  onSelect: (key: string) => void;
}) {
  if (items.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ul aria-label={label} className="flex flex-col gap-1 p-2">
      {items.map((item) => {
        const selected = item.key === selectedKey;
        return (
          <li key={item.key}>
            <button
              type="button"
              aria-current={selected ? "true" : undefined}
              className={cn(
                "w-full rounded-lg px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                selected && "bg-muted font-medium",
              )}
              onClick={() => onSelect(item.key)}
            >
              <span className="block truncate text-sm">{item.title}</span>
              <span className="block truncate text-xs font-normal text-muted-foreground">{item.meta}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
