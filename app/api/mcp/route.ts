import { parseSessionAction } from "@/lib/mcp/body";
import { explainMcpError } from "@/lib/mcp/errors";
import {
  callTool,
  closeAllSessions,
  closeSession,
  getPrompt,
  openSession,
  readResource,
  resumeSessions,
} from "@/lib/mcp/sessions";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  try {
    const action = parseSessionAction(body);
    if (action.action === "close-all") {
      await closeAllSessions();
      return Response.json({ closed: true });
    }
    if (action.action === "close") {
      await closeSession(action.id);
      return Response.json({ closed: true });
    }
    if (action.action === "resume") {
      const sessions = await resumeSessions(action.ids, request.signal);
      return Response.json({ sessions });
    }
    if (action.action === "connect") {
      const catalog = await openSession(action.input, request.signal);
      return Response.json({ catalog });
    }
    if (action.action === "call-tool") {
      const result = await callTool(action.id, action.name, action.arguments, request.signal);
      return Response.json({ result });
    }
    if (action.action === "read-resource") {
      const result = await readResource(action.id, action.uri, request.signal);
      return Response.json({ result });
    }
    const result = await getPrompt(action.id, action.name, action.arguments, request.signal);
    return Response.json({ result });
  } catch (error) {
    const failure = explainMcpError(error);
    return Response.json({ message: failure.message }, { status: failure.status });
  }
}
