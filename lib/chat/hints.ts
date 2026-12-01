export type PromptHint = {
  command: string;
  label: string;
  text: string;
};

export const PROMPT_HINTS: PromptHint[] = [
  {
    command: "/요약",
    label: "내용 요약",
    text: "다음 내용을 핵심만 짧게 요약해 줘.\n\n",
  },
  {
    command: "/번역",
    label: "한국어 번역",
    text: "다음 문장을 자연스러운 한국어로 번역해 줘.\n\n",
  },
  {
    command: "/정리",
    label: "항목으로 정리",
    text: "다음 내용을 이해하기 쉽게 항목으로 정리해 줘.\n\n",
  },
  {
    command: "/설명",
    label: "쉽게 설명",
    text: "다음 개념을 처음 듣는 사람도 이해하게 설명해 줘.\n\n",
  },
];

export function filterPromptHints(input: string): PromptHint[] {
  const query = input.trim();
  if (!query.startsWith("/") || query.includes("\n")) return [];
  const needle = query.slice(1).trim().toLowerCase();
  return PROMPT_HINTS.filter((hint) => {
    const command = hint.command.slice(1).toLowerCase();
    return command.startsWith(needle) || hint.label.toLowerCase().includes(needle);
  });
}

export function expandPromptHint(input: string): string {
  const exact = PROMPT_HINTS.find((hint) => hint.command === input.trim());
  return exact ? exact.text : input;
}
