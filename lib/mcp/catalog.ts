import type { PromptSpec, ResourceSpec, ServerCatalog, ToolField, ToolSpec } from "@/lib/inspector/types";

export function toCatalog(tools: unknown, resources: unknown, prompts: unknown): ServerCatalog {
  return {
    tools: normalizeTools(tools),
    resources: normalizeResources(resources),
    prompts: normalizePrompts(prompts),
  };
}

function normalizeTools(value: unknown): ToolSpec[] {
  if (!Array.isArray(value)) return [];
  const tools: ToolSpec[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.name !== "string" || !entry.name.trim()) continue;
    const schema = isRecord(entry.inputSchema) ? entry.inputSchema : { type: "object", properties: {} };
    tools.push({
      name: entry.name,
      description: text(entry.description),
      fields: fieldsFromSchema(schema),
      inputSchema: schema,
    });
  }
  return tools;
}

function normalizeResources(value: unknown): ResourceSpec[] {
  if (!Array.isArray(value)) return [];
  const resources: ResourceSpec[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.uri !== "string" || !entry.uri.trim()) continue;
    const uri = entry.uri;
    resources.push({
      uri,
      name: text(entry.name) || uri,
      description: text(entry.description),
      mimeType: text(entry.mimeType),
    });
  }
  return resources;
}

function normalizePrompts(value: unknown): PromptSpec[] {
  if (!Array.isArray(value)) return [];
  const prompts: PromptSpec[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.name !== "string" || !entry.name.trim()) continue;
    prompts.push({
      name: entry.name,
      description: text(entry.description),
      arguments: normalizeArguments(entry.arguments),
    });
  }
  return prompts;
}

function normalizeArguments(value: unknown): PromptSpec["arguments"] {
  if (!Array.isArray(value)) return [];
  const args: PromptSpec["arguments"] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.name !== "string" || !entry.name.trim()) continue;
    args.push({
      name: entry.name,
      description: text(entry.description),
      required: entry.required === true,
    });
  }
  return args;
}

function fieldsFromSchema(schema: Record<string, unknown>): ToolField[] {
  if (!isRecord(schema.properties)) return [];
  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((item): item is string => typeof item === "string")
      : [],
  );
  const fields: ToolField[] = [];
  for (const [name, value] of Object.entries(schema.properties)) {
    if (!name) continue;
    const property = isRecord(value) ? value : {};
    fields.push({
      name,
      type: fieldType(property),
      description: fieldDescription(property),
      required: required.has(name),
    });
  }
  return fields;
}

function fieldType(schema: Record<string, unknown>): ToolField["type"] {
  const raw = Array.isArray(schema.type) ? schema.type.find((item) => item !== "null") : schema.type;
  if (raw === "boolean") return "boolean";
  if (raw === "number" || raw === "integer") return "number";
  if (raw === "object" || raw === "array" || schema.properties || schema.items) return "json";
  return "string";
}

function fieldDescription(schema: Record<string, unknown>): string {
  const description = text(schema.description);
  const enums = Array.isArray(schema.enum)
    ? schema.enum.filter((item) => ["string", "number", "boolean"].includes(typeof item))
    : [];
  const hint = enums.length > 0 ? `가능한 값: ${enums.join(", ")}` : "";
  return [description, hint].filter(Boolean).join(" ").slice(0, 400);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 400) : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
