import { NextResponse } from "next/server";
import { writeMatchToRtdb } from "@/lib/firebase-admin";
import { writeMatchToFirestore } from "@/lib/firestore-rest";
import { sendMockFcm } from "@/lib/mock-fcm";
import { persistScoreEvent } from "@/lib/database";
import { publishSseEvent } from "@/lib/sse-bus";
import type { ScoreEvent } from "@/lib/types";

const labels = ["Goal", "Yellow card", "Corner", "Substitution", "Match update"];

// POC only: one webhook deliberately drives all three realtime options for side-by-side comparison.
// Production chooses one configured strategy after validating the vendor payload.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: matchId } = await params;
  const event: ScoreEvent = {
    id: crypto.randomUUID(),
    matchId,
    minute: Math.floor(Math.random() * 90) + 1,
    home: Math.floor(Math.random() * 5),
    away: Math.floor(Math.random() * 5),
    label: labels[Math.floor(Math.random() * labels.length)],
    at: new Date().toISOString()
  };

  const canonicalStorage = await persistScoreEvent(event);
  const rtdbStorage = await writeMatchToRtdb(event);
  const firestoreStorage = await writeMatchToFirestore(event);
  publishSseEvent(event);
  const notification = sendMockFcm(event);

  return NextResponse.json({
    ok: true,
    mode: "poc-three-way-delivery",
    canonicalStorage,
    rtdbStorage,
    firestoreStorage,
    sse: "published",
    notification,
    event
  });
}