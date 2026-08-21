export type ScoreEvent = {
  id: string;
  matchId: string;
  minute: number;
  home: number;
  away: number;
  label: string;
  at: string;
};

export type Subscription = { close: () => void; ready: Promise<void> };

export type MatchSummary = {
  id: string;
  homeName: string;
  awayName: string;
  kickoff: string;
  competition: string;
};

export const initialScore: ScoreEvent = {
  id: "initial",
  matchId: "demo-match",
  minute: 0,
  home: 0,
  away: 0,
  label: "Waiting for the first update",
  at: new Date().toISOString()
};
