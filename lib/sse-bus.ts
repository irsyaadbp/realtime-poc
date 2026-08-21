import type { ScoreEvent } from "./types";

type SseClient = { controller: ReadableStreamDefaultController<Uint8Array>; matchId: string };
type SseBus = { clients: Set<SseClient>; latestByMatch: Map<string, ScoreEvent> };

const globalBus = globalThis as typeof globalThis & { __liveScoreSseBus?: SseBus };
const encoder = new TextEncoder();

export function getSseBus(): SseBus {
  globalBus.__liveScoreSseBus ??= { clients: new Set(), latestByMatch: new Map() };
  return globalBus.__liveScoreSseBus;
}

export function publishSseEvent(event: ScoreEvent) {
  const bus = getSseBus();
  bus.latestByMatch.set(event.matchId, event);
  const message = encoder.encode(`id: ${event.id}\nevent: score\ndata: ${JSON.stringify(event)}\n\n`);
  for (const client of bus.clients) {
    if (client.matchId !== event.matchId) continue;
    try { client.controller.enqueue(message); } catch { bus.clients.delete(client); }
  }
}

export function sseEncoder() { return encoder; }
