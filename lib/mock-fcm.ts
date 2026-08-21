import type { ScoreEvent } from "./types";

export type MockFcmNotification = {
  id: string;
  title: string;
  body: string;
  matchId: string;
  deepLink: string;
  sentAt: string;
};

function makeMockFcmPayload(event: ScoreEvent): MockFcmNotification {
  return {
    id: `mock-fcm-${event.id}`,
    title: "Live score update",
    body: `${event.label} · ${event.home} — ${event.away}`,
    matchId: event.matchId,
    deepLink: `/matches/${event.matchId}`,
    sentAt: new Date().toISOString()
  };
}

// Backend-only in production: this is where the webhook would call FCM.
export function sendMockFcm(event: ScoreEvent): MockFcmNotification {
  return makeMockFcmPayload(event);
}

// Frontend-only POC simulation. The payload is logged instead of rendered as a toast.
export function logMockFcm(event: ScoreEvent): void {
  console.info("[FCM mock] Received push notification", makeMockFcmPayload(event));
}