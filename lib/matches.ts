import type { MatchSummary } from "./types";

export const matches: MatchSummary[] = [
  { id: "demo-match", homeName: "Jakarta FC", awayName: "Bandung United", kickoff: "Live now", competition: "Indonesia POC League" },
  { id: "match-002", homeName: "Surabaya City", awayName: "Bali Warriors", kickoff: "19:30 WIB", competition: "Indonesia POC League" },
  { id: "match-003", homeName: "Medan Stars", awayName: "Makassar FC", kickoff: "21:00 WIB", competition: "Indonesia POC League" }
];

export function getMatch(matchId: string) {
  return matches.find((match) => match.id === matchId) ?? matches[0];
}
