import { isAbortError, maskSecrets } from "@/lib/chat/errors";

export class McpFailure extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "McpFailure";
    this.status = status;
  }
}

export function explainMcpError(error: unknown, stderr = ""): McpFailure {
  if (error instanceof McpFailure) return error;
  if (isAbortError(error)) return new McpFailure("연결이 취소되었습니다.", 400);

  if (hasCode(error, "ENOENT")) {
    return new McpFailure("명령을 찾지 못했습니다. 명령과 PATH를 확인하세요.", 400);
  }
  if (hasCode(error, "EACCES") || hasCode(error, "EPERM")) {
    return new McpFailure("명령을 실행할 권한이 없습니다.", 400);
  }
  if (hasCode(error, "ECONNREFUSED") || hasCode(error, "ENOTFOUND") || hasCode(error, "ECONNRESET")) {
    return new McpFailure("서버 주소에 연결하지 못했습니다. URL과 서버 실행 상태를 확인하세요.", 502);
  }

  const code = readCode(error);
  if (code === "REQUEST_TIMEOUT") {
    return new McpFailure(withStderr("서버 응답 시간이 초과되었습니다.", stderr), 504);
  }
  if (code === "CONNECTION_CLOSED") {
    const extra = readableStderr(stderr);
    if (!extra) {
      return new McpFailure("명령을 실행하지 못했거나 서버 연결이 끊어졌습니다. 명령과 PATH를 확인하세요.", 502);
    }
    return new McpFailure(withStderr("서버 연결이 끊어졌습니다.", extra), 502);
  }

  const httpStatus = readHttpStatus(error);
  if (httpStatus === 401 || httpStatus === 403) {
    return new McpFailure("서버가 인증을 거부했습니다. 헤더를 확인하세요.", 502);
  }
  if (httpStatus === 404) {
    return new McpFailure("이 주소에서 MCP 서버를 찾지 못했습니다.", 502);
  }
  if (httpStatus !== undefined && httpStatus >= 500) {
    return new McpFailure("MCP 서버가 오류를 반환했습니다.", 502);
  }

  const message = error instanceof Error ? error.message : "";
  const cleaned = maskSecrets(message).replace(/\s+/g, " ").trim().slice(0, 300);
  if (!cleaned || /fetch failed|econnrefused|enotfound/i.test(cleaned)) {
    return new McpFailure("서버 주소에 연결하지 못했습니다. URL과 서버 실행 상태를 확인하세요.", 502);
  }
  return new McpFailure(withStderr(cleaned, stderr), 502);
}

export function isSkippableListError(error: unknown): boolean {
  const code = readCode(error);
  return code === -32601 || code === "CAPABILITY_NOT_SUPPORTED";
}

function withStderr(message: string, stderr: string): string {
  const extra = readableStderr(stderr);
  if (!extra || message.includes(extra.slice(0, 40))) return message;
  return `${message} ${extra}`.slice(0, 400);
}

function readableStderr(stderr: string): string {
  const extra = maskSecrets(stderr).replace(/\s+/g, " ").trim().slice(-240);
  if (!extra || extra.includes("\uFFFD")) return "";
  return extra;
}

function readCode(error: unknown): string | number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" || typeof code === "number") return code;
  return undefined;
}

function readHttpStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const data = (error as { data?: unknown }).data;
  if (typeof data === "object" && data !== null) {
    const status = (data as { status?: unknown }).status;
    if (typeof status === "number" && status >= 400 && status <= 599) return status;
  }
  const cause = (error as { cause?: unknown }).cause;
  if (cause && cause !== error) return readHttpStatus(cause);
  return undefined;
}

function hasCode(error: unknown, expected: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { code?: unknown; cause?: unknown };
  if (record.code === expected) return true;
  return record.cause ? hasCode(record.cause, expected) : false;
}
