import { isAbortError, mapLlmError, maskSecrets } from "@/lib/chat/errors";
import { normalizeSummaryTitle } from "@/lib/chat/title";
import { summarizeQuestionTitle } from "@/lib/gemini";

const MAX_QUESTION_LENGTH = 8000;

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

  const question = readQuestion(body);
  if (!question) {
    return Response.json({ code: "bad_request", message: "질문을 확인해 주세요." }, { status: 400 });
  }

  try {
    const title = normalizeSummaryTitle(await summarizeQuestionTitle(question, request.signal));
    if (!title) {
      return Response.json(
        { code: "llm_unavailable", message: "제목을 만들지 못했습니다." },
        { status: 502 },
      );
    }
    return Response.json({ title });
  } catch (error) {
    if (request.signal.aborted || isAbortError(error)) {
      return new Response(null, { status: 499 });
    }
    const mapped = mapLlmError(error);
    const detail = error instanceof Error ? error.message : "unknown error";
    console.error("[chat] title failed", {
      code: mapped.code,
      status: mapped.status ?? null,
      detail: maskSecrets(detail).slice(0, 300),
    });
    return Response.json({ code: mapped.code, message: mapped.message }, { status: 502 });
  }
}

function readQuestion(body: unknown): string {
  if (typeof body !== "object" || body === null || !("question" in body)) return "";
  const question = (body as { question?: unknown }).question;
  if (typeof question !== "string") return "";
  const text = question.trim();
  if (!text || text.length > MAX_QUESTION_LENGTH) return "";
  return text;
}
