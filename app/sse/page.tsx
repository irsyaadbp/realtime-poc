import type { Metadata } from "next";
import { MatchList } from "@/components/match-list";

export const metadata: Metadata = {
  title: "Custom DB and SSE Live Scores",
  description: "Browse live score matches using canonical history from a custom database and Server-Sent Events."
};

export default function SseMatches() {
  return <MatchList provider="Custom DB + SSE" detailPath="/sse/detail" />;
}