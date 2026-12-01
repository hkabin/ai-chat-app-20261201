import type { Metadata } from "next";
import { InspectorScreen } from "./inspector-screen";

export const metadata: Metadata = {
  title: "MCP Inspector",
  description: "MCP 서버의 Tools, Resources, Prompts를 살펴보고 시험합니다.",
};

export default function InspectorPage() {
  return <InspectorScreen />;
}
