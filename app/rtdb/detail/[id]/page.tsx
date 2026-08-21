import type { Metadata } from "next";
import { DynamicMatchDetail } from "@/components/dynamic-match-detail";
import { getMatch } from "@/lib/matches";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const match = getMatch(id);
  return {
    title: `${match.homeName} vs ${match.awayName} - Firebase RTDB`,
    description: `Follow ${match.homeName} vs ${match.awayName} live with Firebase Realtime Database.`
  };
}

export default async function RtdbMatchDetail({ params }: PageProps) {
  const { id } = await params;
  return <DynamicMatchDetail provider="firebase" matchId={id} />;
}