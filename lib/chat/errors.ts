import { LLM_ERROR_CODE, LLM_ERROR_MESSAGE } from "@/lib/chat/types";

export type MappedChatError = {
  code: string;
  message: string;
  status?: number;
};

export function mapLlmError(error: unknown): MappedChatError {
  const status = readStatus(error);
  if (
    status === 401 ||
    status === 403 ||
    status === 429 ||
    (status !== undefined && status >= 500)
  ) {
    return { code: LLM_ERROR_CODE, message: LLM_ERROR_MESSAGE, status };
  }

  if (status === 400) {
    return {
      code: "bad_request",
      message: "요청을 처리하지 못했습니다. 내용을 조금 바꿔 다시 보내 주세요.",
      status,
    };
  }

  return { code: LLM_ERROR_CODE, message: LLM_ERROR_MESSAGE, status };
}

export function maskSecrets(value: string): string {
  return value
    .replace(/AIza[0-9A-Za-z_-]{8,}/g, "[REDACTED]")
    .replace(/AQ\.[0-9A-Za-z_-]{8,}/g, "[REDACTED]")
    .replace(/([?&#]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(
      /(api[_-]?key|authorization|token|secret|password)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi,
      "$1$2[REDACTED]",
    );
}

export function isAbortError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { name?: unknown; code?: unknown };
  return record.name === "AbortError" || record.code === "ABORT_ERR";
}

function readStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const record = error as { status?: unknown; statusCode?: unknown };
  for (const value of [record.status, record.statusCode]) {
    if (typeof value === "number" && value >= 400 && value <= 599) return value;
  }
  return undefined;
}
