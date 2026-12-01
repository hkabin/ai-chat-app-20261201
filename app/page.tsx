import { ChatScreen } from "./chat-screen";

export default function Home() {
  const model = process.env.GEMINI_MODEL?.trim() || process.env.LLM_MODEL?.trim() || "모델 미설정";
  return <ChatScreen model={model} />;
}
