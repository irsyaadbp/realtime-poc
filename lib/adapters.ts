import type { ScoreEvent, Subscription } from "./types";

type Listener = (event: ScoreEvent) => void;

function mockRtdbStream(listener: Listener, matchId: string): Subscription {
  const timer = window.setInterval(() => listener({
    id: `rtdb-${Date.now()}`,
    matchId,
    minute: Math.floor(Math.random() * 90) + 1,
    home: Math.floor(Math.random() * 4),
    away: Math.floor(Math.random() * 4),
    label: "RTDB mock update",
    at: new Date().toISOString()
  }), 5000);
  return { close: () => window.clearInterval(timer), ready: Promise.resolve() };
}

function mockFirestoreStream(listener: Listener, matchId: string): Subscription {
  const timer = window.setInterval(() => listener({
    id: `firestore-${Date.now()}`,
    matchId,
    minute: Math.floor(Math.random() * 90) + 1,
    home: Math.floor(Math.random() * 4),
    away: Math.floor(Math.random() * 4),
    label: "Firestore mock update",
    at: new Date().toISOString()
  }), 5000);
  return { close: () => window.clearInterval(timer), ready: Promise.resolve() };
}

export async function subscribeRtdb(matchId: string, listener: Listener): Promise<Subscription> {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL
  };
  if (!config.apiKey || !config.projectId || !config.appId || !config.databaseURL) return mockRtdbStream(listener, matchId);

  const [{ getApps, initializeApp }, { getDatabase, onChildAdded, onValue, ref }] = await Promise.all([
    import("firebase/app"),
    import("firebase/database")
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  const eventsRef = ref(getDatabase(app), `matches/${matchId}/events`);
  let markInitialLoadComplete: () => void;
  const ready = new Promise<void>((resolve) => { markInitialLoadComplete = resolve; });
  const closeChildAdded = onChildAdded(eventsRef, (snapshot) => {
    const score = snapshot.val() as Partial<ScoreEvent> | null;
    if (!score) return;
    listener({
      id: String(score.id ?? snapshot.key ?? matchId),
      matchId,
      minute: Number(score.minute ?? 0),
      home: Number(score.home ?? 0),
      away: Number(score.away ?? 0),
      label: String(score.label ?? "RTDB update"),
      at: String(score.at ?? new Date().toISOString())
    });
  }, () => markInitialLoadComplete());
  const closeInitialRead = onValue(eventsRef, () => markInitialLoadComplete(), () => markInitialLoadComplete(), { onlyOnce: true });
  return {
    ready,
    close: () => { closeChildAdded(); closeInitialRead(); }
  };
}

export async function subscribeFirestore(matchId: string, listener: Listener): Promise<Subscription> {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  };
  if (!config.apiKey || !config.projectId || !config.appId) return mockFirestoreStream(listener, matchId);

  const [{ getApps, initializeApp }, { collection, getFirestore, onSnapshot }] = await Promise.all([
    import("firebase/app"),
    import("firebase/firestore")
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  const eventsRef = collection(getFirestore(app), "matches", matchId, "events");
  let markInitialLoadComplete: () => void;
  const ready = new Promise<void>((resolve) => { markInitialLoadComplete = resolve; });
  const close = onSnapshot(eventsRef, (snapshot) => {
    for (const change of snapshot.docChanges()) {
      if (change.type === "removed") continue;
      const score = change.doc.data() as Partial<ScoreEvent>;
      listener({
        id: String(score.id ?? change.doc.id),
        matchId,
        minute: Number(score.minute ?? 0),
        home: Number(score.home ?? 0),
        away: Number(score.away ?? 0),
        label: String(score.label ?? "Firestore update"),
        at: String(score.at ?? new Date().toISOString())
      });
    }
    markInitialLoadComplete();
  }, () => markInitialLoadComplete());
  return { close, ready };
}

export function subscribeSse(matchId: string, listener: Listener): Subscription {
  const source = new EventSource(`/api/sse?matchId=${encodeURIComponent(matchId)}`);
  source.addEventListener("score", (message) => listener(JSON.parse(message.data) as ScoreEvent));
  let markReady: () => void;
  const ready = new Promise<void>((resolve) => { markReady = resolve; });
  source.addEventListener("connected", () => markReady());
  source.addEventListener("error", () => markReady(), { once: true });
  return { close: () => source.close(), ready };
}