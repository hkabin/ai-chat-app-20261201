import type { PromptSpec, ToolField } from "./types";

export type ArgumentValue =
  | string
  | number
  | boolean
  | null
  | ArgumentValue[]
  | { [key: string]: ArgumentValue };

export function promptFields(prompt: PromptSpec): ToolField[] {
  return prompt.arguments.map((argument) => ({
    name: argument.name,
    type: "string" as const,
    description: argument.description,
    required: argument.required,
  }));
}

export function emptyValues(fields: ToolField[]): Record<string, string> {
  return Object.fromEntries(fields.map((field) => [field.name, field.type === "boolean" ? "false" : ""]));
}

export function collectArguments(
  fields: ToolField[],
  values: Record<string, string>,
): { ok: true; args: Record<string, ArgumentValue> } | { ok: false; message: string } {
  const args: Record<string, ArgumentValue> = {};
  for (const field of fields) {
    const raw = values[field.name] ?? "";
    if (field.type === "boolean") {
      args[field.name] = raw === "true";
      continue;
    }
    if (!raw.trim()) {
      if (field.required) return { ok: false, message: `${field.name} 값을 입력하세요.` };
      continue;
    }
    if (field.type === "number") {
      const numeric = Number(raw.trim());
      if (!Number.isFinite(numeric)) return { ok: false, message: `${field.name}에는 숫자를 입력하세요.` };
      args[field.name] = numeric;
      continue;
    }
    if (field.type === "json") {
      try {
        args[field.name] = JSON.parse(raw) as ArgumentValue;
      } catch {
        return { ok: false, message: `${field.name} 값은 JSON이어야 합니다.` };
      }
      continue;
    }
    args[field.name] = raw;
  }
  return { ok: true, args };
}
