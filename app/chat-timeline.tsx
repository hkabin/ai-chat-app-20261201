"use client";

import { Loader2, Server } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { findInlineImages, redactImages } from "@/lib/inspector/images";
import type { ChatMessage } from "@/lib/chat/types";
import { ChatMarkdown } from "./chat-markdown";

export function ChatTimeline({
  messages,
  hydrated,
  hasChat,
  streaming,
  onRetry,
}: {
  messages: ChatMessage[];
  hydrated: boolean;
  hasChat: boolean;
  streaming: boolean;
  onRetry: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !stickRef.current) return;
    container.scrollTop = container.scrollHeight;
  }, [messages]);

  return (
    <div
      ref={containerRef}
      aria-label="대화"
      className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(event) => {
        const element = event.currentTarget;
        stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
      }}
    >
      <div className="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-4 px-4 py-6">
        {!hydrated ? (
          <p className="text-sm text-muted-foreground">최근 대화를 불러오는 중입니다.</p>
        ) : !hasChat ? (
          <div className="m-auto max-w-md text-center">
            <p className="text-lg font-medium">채팅이 없습니다.</p>
            <p className="mt-2 text-sm text-muted-foreground">왼쪽에서 새 채팅을 만들어 주세요.</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="m-auto max-w-md text-center">
            <p className="text-lg font-medium">무엇을 이야기할까요?</p>
            <p className="mt-2 text-sm text-muted-foreground">
              메시지를 보내면 답변이 이어서 나타납니다. 입력창에 / 를 입력하면 프롬프트 힌트를 고를 수 있습니다.
            </p>
          </div>
        ) : (
          messages.map((message, index) => (
            <MessageView
              key={message.id}
              message={message}
              hideWaiting={
                message.role === "assistant" &&
                message.status === "streaming" &&
                message.content.length === 0 &&
                messages[index - 1]?.role === "mcp" &&
                messages[index - 1]?.status === "streaming"
              }
              canRetry={message.status === "error" && index === messages.length - 1 && !streaming}
              onRetry={onRetry}
            />
          ))
        )}
      </div>
    </div>
  );
}

function MessageView({
  message,
  hideWaiting,
  canRetry,
  onRetry,
}: {
  message: ChatMessage;
  hideWaiting: boolean;
  canRetry: boolean;
  onRetry: (id: string) => void;
}) {
  if (hideWaiting) return null;
  if (message.role === "user") return <UserBubble message={message} />;
  if (message.role === "mcp") return <McpCard message={message} />;
  return <AssistantBubble message={message} canRetry={canRetry} onRetry={onRetry} />;
}

function UserBubble({ message }: { message: ChatMessage }) {
  return (
    <article className="flex justify-end">
      <div className="max-w-[85%] rounded-2xl bg-chat-user px-4 py-3 text-sm text-chat-user-foreground">
        <p className="wrap-break-word whitespace-pre-wrap">{message.content}</p>
      </div>
    </article>
  );
}

function AssistantBubble({
  message,
  canRetry,
  onRetry,
}: {
  message: ChatMessage;
  canRetry: boolean;
  onRetry: (id: string) => void;
}) {
  const waiting = message.status === "streaming" && message.content.length === 0;

  return (
    <article className="flex justify-start" aria-busy={message.status === "streaming"}>
      <div className="w-fit max-w-[min(100%,42rem)] rounded-2xl bg-muted px-4 py-3 text-foreground">
        {waiting ? (
          <p aria-live="polite" className="animate-pulse text-sm text-muted-foreground">
            응답을 생성하는 중입니다.
          </p>
        ) : (
          <ChatMarkdown content={message.content} />
        )}
        {message.status === "streaming" && message.content.length > 0 ? (
          <span className="mt-2 inline-block h-4 w-1 animate-pulse bg-foreground" aria-hidden="true" />
        ) : null}
        {message.status === "error" ? (
          <div className="mt-3 border-t border-border pt-3">
            <p aria-live="assertive" className="text-destructive">
              {message.errorMessage}
            </p>
            {canRetry ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => onRetry(message.id)}
              >
                다시 시도
              </Button>
            ) : null}
          </div>
        ) : null}
        {message.status === "cancelled" ? (
          <p className="mt-2 text-xs text-muted-foreground">응답이 중지되었습니다.</p>
        ) : null}
      </div>
    </article>
  );
}

function McpCard({ message }: { message: ChatMessage }) {
  const tool = message.tool;
  const running = message.status === "streaming";
  const images = running ? [] : findInlineImages(message.content);
  const result = running ? "" : resultText(message.content);
  const argumentsText = tool ? JSON.stringify(tool.arguments, null, 2) : "";

  return (
    <article className="rounded-xl border border-border bg-card p-4 text-sm text-card-foreground" aria-busy={running}>
      <header className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Server className="size-3.5" />
        <span>{tool?.serverName || message.serverName || "MCP 서버"}</span>
      </header>
      {tool ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-mono text-sm font-medium">{tool.toolName}</h3>
          <div>
            <p className="text-xs text-muted-foreground">매개변수</p>
            <pre className="mt-1 overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap">
              {argumentsText === "{}" ? "없음" : argumentsText}
            </pre>
          </div>
          {running ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              도구를 실행하는 중입니다.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-muted-foreground">결과</p>
              {images.map((src, index) => (
                // The tool result is a data URL, so the image cannot go through the image optimizer.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={index}
                  src={src}
                  alt="도구가 반환한 이미지"
                  className="max-h-80 max-w-full rounded-lg border border-border bg-background object-contain"
                />
              ))}
              {message.status === "error" ? (
                <p className="text-destructive">{message.errorMessage || result}</p>
              ) : (
                <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5 whitespace-pre-wrap">
                  {result}
                </pre>
              )}
            </div>
          )}
          {message.status === "cancelled" ? (
            <p className="text-xs text-muted-foreground">응답이 중지되었습니다.</p>
          ) : null}
        </div>
      ) : (
        <p className="wrap-break-word whitespace-pre-wrap">{message.content}</p>
      )}
    </article>
  );
}

function resultText(content: string): string {
  try {
    return JSON.stringify(redactImages(JSON.parse(content) as unknown), null, 2);
  } catch {
    return content;
  }
}
