import type { Metadata } from "next";
import { DynamicMatchDetail } from "@/components/dynamic-match-detail";
import { getMatch } from "@/lib/matches";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const match = getMatch(id);
  return {
    title: `${match.homeName} vs ${match.awayName} - Cloud Firestore`,
    description: `Follow ${match.homeName} vs ${match.awayName} live with Cloud Firestore.`
  };
}

export default async function FirestoreMatchDetail({ params }: PageProps) {
  const { id } = await params;
  return <DynamicMatchDetail provider="firestore" matchId={id} />;
}