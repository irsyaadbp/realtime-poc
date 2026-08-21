import { neon } from "@neondatabase/serverless";
import type { ScoreEvent } from "./types";

type ScoreEventRow = {
  id: string;
  match_id: string;
  minute: number;
  home_score: number;
  away_score: number;
  label: string;
  occurred_at: string;
};

type EventHistory = { storage: "database" | "memory"; events: ScoreEvent[] };

function getConnectionString() {
  return process.env.DATABASE_URL ?? process.env.NEON_DATABASE_URL;
}

export async function persistScoreEvent(event: ScoreEvent): Promise<"database" | "memory"> {
  const connectionString = getConnectionString();
  if (!connectionString) return "memory";

  const sql = neon(connectionString);
  await sql`
    CREATE TABLE IF NOT EXISTS live_score_events (
      id text PRIMARY KEY,
      match_id text NOT NULL,
      minute integer NOT NULL,
      home_score integer NOT NULL,
      away_score integer NOT NULL,
      label text NOT NULL,
      occurred_at timestamptz NOT NULL
    )
  `;
  await sql`
    INSERT INTO live_score_events (id, match_id, minute, home_score, away_score, label, occurred_at)
    VALUES (${event.id}, ${event.matchId}, ${event.minute}, ${event.home}, ${event.away}, ${event.label}, ${event.at}::timestamptz)
    ON CONFLICT (id) DO NOTHING
  `;
  return "database";
}

export async function listScoreEvents(matchId: string): Promise<EventHistory> {
  const connectionString = getConnectionString();
  if (!connectionString) return { storage: "memory", events: [] };

  const sql = neon(connectionString);
  await sql`
    CREATE TABLE IF NOT EXISTS live_score_events (
      id text PRIMARY KEY,
      match_id text NOT NULL,
      minute integer NOT NULL,
      home_score integer NOT NULL,
      away_score integer NOT NULL,
      label text NOT NULL,
      occurred_at timestamptz NOT NULL
    )
  `;
  const rows = await sql`
    SELECT id, match_id, minute, home_score, away_score, label, occurred_at
    FROM live_score_events
    WHERE match_id = ${matchId}
    ORDER BY occurred_at DESC
    LIMIT 8
  ` as ScoreEventRow[];

  return {
    storage: "database",
    events: rows.map((row) => ({
      id: row.id,
      matchId: row.match_id,
      minute: Number(row.minute),
      home: Number(row.home_score),
      away: Number(row.away_score),
      label: row.label,
      at: String(row.occurred_at)
    }))
  };
}