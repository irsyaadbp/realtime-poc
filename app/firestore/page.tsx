import type { Metadata } from "next";
import { MatchList } from "@/components/match-list";

export const metadata: Metadata = {
  title: "Cloud Firestore Live Scores",
  description: "Browse live score matches powered by a Cloud Firestore realtime listener."
};

export default function FirestoreMatches() {
  return <MatchList provider="Cloud Firestore" detailPath="/firestore/detail" />;
}