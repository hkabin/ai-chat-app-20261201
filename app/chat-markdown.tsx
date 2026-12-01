"use client";

import type { ComponentProps, ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

const remarkPlugins = [remarkGfm];

export function ChatMarkdown({ content }: { content: string }) {
  return (
    <div className="wrap-break-word text-sm leading-6">
      <Markdown remarkPlugins={remarkPlugins} skipHtml components={components}>
        {content}
      </Markdown>
    </div>
  );
}

function safeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:") {
      return value;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function Paragraph({ children }: { children?: ReactNode }) {
  return <p className="my-2 first:mt-0 last:mb-0">{children}</p>;
}

function Heading({ children, level }: { children?: ReactNode; level: 1 | 2 | 3 }) {
  const className = cn(
    "mt-3 mb-1 font-semibold first:mt-0",
    level === 1 && "text-base",
    level === 2 && "text-sm",
    level === 3 && "text-sm",
  );
  if (level === 1) return <h2 className={className}>{children}</h2>;
  if (level === 2) return <h3 className={className}>{children}</h3>;
  return <h4 className={className}>{children}</h4>;
}

function Anchor({ href, children }: { href?: string; children?: ReactNode }) {
  const safe = safeUrl(href);
  if (!safe) return <span>{children}</span>;
  return (
    <a
      href={safe}
      target="_blank"
      rel="noreferrer noopener"
      className="font-medium underline underline-offset-4"
    >
      {children}
    </a>
  );
}

function Code({ className, children, ...props }: ComponentProps<"code">) {
  return (
    <code
      className={cn("rounded-md bg-background px-1 py-0.5 font-mono text-[0.85em]", className)}
      {...props}
    >
      {children}
    </code>
  );
}

const components = {
  p: Paragraph,
  h1: ({ children }: { children?: ReactNode }) => <Heading level={1}>{children}</Heading>,
  h2: ({ children }: { children?: ReactNode }) => <Heading level={2}>{children}</Heading>,
  h3: ({ children }: { children?: ReactNode }) => <Heading level={3}>{children}</Heading>,
  h4: ({ children }: { children?: ReactNode }) => <Heading level={3}>{children}</Heading>,
  h5: ({ children }: { children?: ReactNode }) => <Heading level={3}>{children}</Heading>,
  h6: ({ children }: { children?: ReactNode }) => <Heading level={3}>{children}</Heading>,
  a: Anchor,
  ul: ({ children }: { children?: ReactNode }) => (
    <ul className="my-2 list-disc space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ul>
  ),
  ol: ({ children }: { children?: ReactNode }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ol>
  ),
  li: ({ children }: { children?: ReactNode }) => <li className="[&>p]:my-0">{children}</li>,
  blockquote: ({ children }: { children?: ReactNode }) => (
    <blockquote className="my-2 border-l-2 border-border pl-3 text-muted-foreground first:mt-0 last:mb-0">
      {children}
    </blockquote>
  ),
  pre: ({ children }: { children?: ReactNode }) => (
    <pre className="my-2 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-xs leading-5 first:mt-0 last:mb-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs">
      {children}
    </pre>
  ),
  code: Code,
  hr: () => <hr className="my-3 border-border" />,
  strong: ({ children }: { children?: ReactNode }) => <strong className="font-semibold">{children}</strong>,
  table: ({ children }: { children?: ReactNode }) => (
    <div className="my-2 overflow-x-auto first:mt-0 last:mb-0">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  th: ({ children }: { children?: ReactNode }) => (
    <th className="border border-border bg-background px-2 py-1 font-medium">{children}</th>
  ),
  td: ({ children }: { children?: ReactNode }) => (
    <td className="border border-border px-2 py-1 align-top">{children}</td>
  ),
  input: ({ checked, type }: { checked?: boolean; type?: string }) => (
    <input type={type} checked={checked} disabled readOnly className="mr-2 align-middle" />
  ),
  img: ({ src, alt }: { src?: string | Blob; alt?: string }) => {
    if (typeof src !== "string") return null;
    const safe = safeUrl(src);
    if (!safe) return null;
    return (
      // Markdown images come from arbitrary hosts, so the Next image optimizer cannot be used.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={safe} alt={alt ?? ""} className="my-2 max-w-full rounded-lg" />
    );
  },
};
