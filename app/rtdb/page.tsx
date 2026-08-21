import type { Metadata } from "next";
import { MatchList } from "@/components/match-list";

export const metadata: Metadata = {
  title: "Firebase RTDB Live Scores",
  description: "Browse live score matches powered by a Firebase Realtime Database event-feed listener."
};

export default function FirebaseMatches() {
  return <MatchList provider="Firebase RTDB" detailPath="/rtdb/detail" />;
}