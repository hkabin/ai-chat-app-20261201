import { isAbortError, mapLlmError, maskSecrets } from "@/lib/chat/errors";
import { parseChatServers, streamChatReply } from "@/lib/chat/reply";
import type { ChatStreamEvent } from "@/lib/chat/types";
import { ChatRequestError, parseChatMessages } from "@/lib/gemini";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { code: "bad_request", message: "요청 형식이 올바르지 않습니다." },
      { status: 400 },
    );
  }

  let messages;
  try {
    messages = parseChatMessages(body);
  } catch (error) {
    const message =
      error instanceof ChatRequestError ? error.message : "요청 형식이 올바르지 않습니다.";
    return Response.json({ code: "bad_request", message }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ChatStreamEvent) => {
        if (request.signal.aborted) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // The client already closed the stream.
        }
      };

      try {
        for await (const event of streamChatReply(messages, parseChatServers(body), request.signal)) {
          if (request.signal.aborted) return;
          send(event);
        }
        if (!request.signal.aborted) send({ type: "done" });
      } catch (error) {
        if (request.signal.aborted || isAbortError(error)) return;
        const mapped = mapLlmError(error);
        const detail = error instanceof Error ? error.message : "unknown error";
        console.error("[chat] stream failed", {
          code: mapped.code,
          status: mapped.status ?? null,
          detail: maskSecrets(detail).slice(0, 300),
        });
        send({ type: "error", code: mapped.code, message: mapped.message });
      } finally {
        try {
          controller.close();
        } catch {
          // The stream is already closed.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
