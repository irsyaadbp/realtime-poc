import type { Metadata } from "next";
import { DynamicMatchDetail } from "@/components/dynamic-match-detail";
import { getMatch } from "@/lib/matches";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const match = getMatch(id);
  return {
    title: `${match.homeName} vs ${match.awayName} - Custom DB and SSE`,
    description: `Follow ${match.homeName} vs ${match.awayName} live with a custom database and Server-Sent Events.`
  };
}

export default async function SseMatchDetail({ params }: PageProps) {
  const { id } = await params;
  return <DynamicMatchDetail provider="sse" matchId={id} />;
}