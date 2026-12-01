const TARGET_TITLE_LENGTH = 50;
const MAX_TITLE_LENGTH = 60;

export function titleFromQuestion(question: string): string {
  const text = question.replace(/\s+/g, " ").trim();
  if (!text) return "새 채팅";
  if (text.length <= TARGET_TITLE_LENGTH) return text;
  return text.slice(0, TARGET_TITLE_LENGTH).trim();
}

export function normalizeSummaryTitle(value: string): string {
  const text = value
    .replace(/[\r\n]+/g, " ")
    .replace(/^(제목|title)\s*[:：]\s*/i, "")
    .replace(/[*_`#>[\]()~]/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  if (text.length <= MAX_TITLE_LENGTH) return text;
  return text.slice(0, TARGET_TITLE_LENGTH).trim();
}

export function normalizeManualTitle(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (text.length <= MAX_TITLE_LENGTH) return text;
  return text.slice(0, MAX_TITLE_LENGTH).trim();
}

export function shouldSummarizeQuestion(question: string): boolean {
  return question.replace(/\s+/g, " ").trim().length > TARGET_TITLE_LENGTH;
}
