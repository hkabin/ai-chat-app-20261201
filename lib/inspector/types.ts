export type TransportKind = "stdio" | "http";

export type ConnectionStatus = "disconnected" | "connecting" | "connected";

export type KeyValue = {
  id: string;
  key: string;
  value: string;
};

export type InspectorServer = {
  id: string;
  name: string;
  transport: TransportKind;
  command: string;
  args: string[];
  env: KeyValue[];
  url: string;
  headers: KeyValue[];
  status: ConnectionStatus;
  catalog: ServerCatalog | null;
  error: string | null;
};

export type ServerDraft = {
  id: string | null;
  name: string;
  transport: TransportKind;
  command: string;
  argsText: string;
  env: KeyValue[];
  url: string;
  headers: KeyValue[];
};

export type ToolField = {
  name: string;
  type: "string" | "number" | "boolean" | "json";
  description: string;
  required: boolean;
};

export type ToolSpec = {
  name: string;
  description: string;
  fields: ToolField[];
  inputSchema: unknown;
};

export type ResourceSpec = {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
};

export type ServerCatalog = {
  tools: ToolSpec[];
  resources: ResourceSpec[];
  prompts: PromptSpec[];
};

export type PromptArgument = {
  name: string;
  description: string;
  required: boolean;
};

export type PromptSpec = {
  name: string;
  description: string;
  arguments: PromptArgument[];
};

export function statusLabel(status: ConnectionStatus): string {
  if (status === "connected") return "연결됨";
  if (status === "connecting") return "연결 중";
  return "연결 안 됨";
}

export function transportLabel(transport: TransportKind): string {
  return transport === "stdio" ? "STDIO" : "Streamable HTTP";
}

export function serverSummary(server: InspectorServer): string {
  if (server.transport === "stdio") return [server.command, ...server.args].join(" ");
  return server.url;
}
