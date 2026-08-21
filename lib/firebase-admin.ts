import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getFirestore } from "firebase-admin/firestore";
import type { ScoreEvent } from "./types";

type RawServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

function getFirebaseAdminApp(rawServiceAccount: string) {
  const serviceAccount = JSON.parse(rawServiceAccount) as RawServiceAccount;
  return getApps()[0] ?? initializeApp({
    credential: cert({
      projectId: serviceAccount.project_id,
      clientEmail: serviceAccount.client_email,
      privateKey: serviceAccount.private_key
    }),
    databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL
  });
}

export async function writeMatchToRtdb(event: ScoreEvent): Promise<"rtdb" | "not-configured"> {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const databaseURL = process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL;
  if (!rawServiceAccount || !databaseURL) return "not-configured";

  const app = getFirebaseAdminApp(rawServiceAccount);
  await getDatabase(app).ref(`matches/${event.matchId}/events`).push(event);
  return "rtdb";
}

export async function writeMatchToFirestore(event: ScoreEvent): Promise<"firestore" | "not-configured"> {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) return "not-configured";

  const app = getFirebaseAdminApp(rawServiceAccount);
  await getFirestore(app)
    .collection("matches")
    .doc(event.matchId)
    .collection("events")
    .doc(event.id)
    .set(event);
  return "firestore";
}