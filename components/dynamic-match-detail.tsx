"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { subscribeFirestore, subscribeRtdb, subscribeSse } from "@/lib/adapters";
import { getMatch } from "@/lib/matches";
import { logMockFcm } from "@/lib/mock-fcm";
import { initialScore, type ScoreEvent, type Subscription } from "@/lib/types";

type Provider = "firebase" | "firestore" | "sse";
type EventHistoryResponse = { events: ScoreEvent[] };

function mergeEvents(previous: ScoreEvent[], incoming: ScoreEvent[]) {
  const byId = new Map(previous.map((event) => [event.id, event]));
  for (const event of incoming) byId.set(event.id, event);
  return [...byId.values()]
    .sort((left, right) => Date.parse(right.at) - Date.parse(left.at))
    .slice(0, 8);
}

export function DynamicMatchDetail({ provider, matchId }: { provider: Provider; matchId: string }) {
  const match = getMatch(matchId);
  const providerLabel = provider === "firebase" ? "FIREBASE RTDB" : provider === "firestore" ? "CLOUD FIRESTORE" : "CUSTOM DB + SSE";
  const listPath = provider === "firebase" ? "/rtdb" : provider === "firestore" ? "/firestore" : "/sse";
  const [score, setScore] = useState<ScoreEvent>({ ...initialScore, matchId });
  const [events, setEvents] = useState<ScoreEvent[]>([]);
  const [status, setStatus] = useState("Connecting");
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const subscription = useRef<Subscription | null>(null);

  const reportBenchmark = (action: "ready" | "receipt", event?: ScoreEvent) => {
    const searchParams = new URLSearchParams(window.location.search);
    const sessionId = searchParams.get("benchmark");
    const subscriberId = searchParams.get("subscriber");
    if (!sessionId || !subscriberId) return;
    const benchmarkProvider = provider === "firebase" ? "rtdb" : provider;
    void fetch("/api/benchmark", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        action,
        sessionId,
        provider: benchmarkProvider,
        subscriberId,
        ...(event ? { eventId: event.id, receivedAt: Date.now() } : {})
      })
    });
  };

  useEffect(() => {
    let cancelled = false;
    const receive = (event: ScoreEvent) => {
      setScore(event);
      setEvents((previous) => mergeEvents(previous, [event]));
      logMockFcm(event);
      reportBenchmark("receipt", event);
    };
    const hydrateSseHistory = async () => {
      try {
        const response = await fetch(`/api/matches/${encodeURIComponent(matchId)}/events`, { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const history = await response.json() as EventHistoryResponse;
        if (cancelled || history.events.length === 0) return;
        setEvents((previous) => mergeEvents(previous, history.events));
        setScore((current) => current.id === "initial" || Date.parse(history.events[0].at) > Date.parse(current.at)
          ? history.events[0]
          : current);
      } finally {
        if (!cancelled) setIsLoadingHistory(false);
      }
    };
    const connect = async () => {
      if (provider === "sse") {
        setIsLoadingHistory(true);
        const next = subscribeSse(matchId, receive);
        if (cancelled) next.close();
        else {
          subscription.current = next;
          setStatus("Live");
          void next.ready.then(() => { if (!cancelled) reportBenchmark("ready"); });
          void hydrateSseHistory();
        }
        return;
      }
      setIsLoadingHistory(true);
      const next = await (provider === "firestore" ? subscribeFirestore(matchId, receive) : subscribeRtdb(matchId, receive));
      if (cancelled) next.close();
      else {
        subscription.current = next;
        setStatus("Live");
        void next.ready.then(() => {
          if (!cancelled) {
            setIsLoadingHistory(false);
            reportBenchmark("ready");
          }
        });
      }
    };
    void connect();
    return () => { cancelled = true; subscription.current?.close(); subscription.current = null; };
  }, [matchId, provider]);

  return <main className="route-shell destijl-route">
    <Link className="back destijl-back" href={listPath}>&larr; Match list</Link>
    <p className="kicker destijl-kicker">{providerLabel} · MATCH DETAIL</p>
    <section className="detail-layout destijl-detail-layout">
      <article className="detail-card destijl-detail-card">
        <div className="detail-header"><div><span>{match.competition}</span><h1>{match.homeName} <em>vs</em> {match.awayName}</h1></div><b>{status}</b></div>
        {isLoadingHistory ? <><div className="scoreboard score-skeleton" role="status" aria-label="Loading saved score"><div><small>{match.homeName}</small><i className="skeleton-block skeleton-score" /></div><i className="skeleton-block skeleton-minute" /><div><small>{match.awayName}</small><i className="skeleton-block skeleton-score" /></div></div><div className="last-event last-event-skeleton"><small>LAST EVENT</small><i className="skeleton-block skeleton-event-label" /><i className="skeleton-block skeleton-event-time" /></div></> : <><div className="scoreboard"><div><small>{match.homeName}</small><strong>{score.home}</strong></div><em>{score.minute}&apos;</em><div><small>{match.awayName}</small><strong>{score.away}</strong></div></div><div className="last-event"><small>LAST EVENT</small><strong>{score.label}</strong><span>{score.id === "initial" ? "Waiting for live update" : new Date(score.at).toLocaleTimeString()}</span></div></>}
        {isLoadingHistory ? <div className="webhook-skeleton" role="status" aria-label="Loading match data"><i className="skeleton-block" /></div> : <button className="webhook-link" type="button" onClick={() => window.open(`/webhook/${encodeURIComponent(matchId)}`, "_blank", "noopener,noreferrer")}>Generate random vendor webhook event</button>}
      </article>
      <aside className="event-panel destijl-event-panel"><p className="kicker destijl-kicker">RECEIVED EVENTS</p>{isLoadingHistory ? <p className="intro" role="status">Loading saved match history...</p> : events.length === 0 ? <p className="intro">This browser is waiting for realtime events.</p> : events.map((event) => <article key={event.id}><small>{new Date(event.at).toLocaleTimeString()}</small><span>{event.label}</span><b>{event.home} - {event.away}</b></article>)}</aside>
    </section>
  </main>;
}