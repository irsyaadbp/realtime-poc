import "server-only";

export type BenchmarkProvider = "rtdb" | "firestore" | "sse";

type BenchmarkEvent = {
  id: string;
  createdAt: number;
  webhookDurationMs: number;
};

type BenchmarkReceipt = {
  clientKey: string;
  provider: BenchmarkProvider;
  subscriberId: string;
  eventId: string;
  receivedAt: number;
};

type BenchmarkSession = {
  createdAt: string;
  expectedClients: Set<string>;
  readyClients: Set<string>;
  events: Map<string, BenchmarkEvent>;
  receipts: Map<string, BenchmarkReceipt>;
};

const globalBenchmarkStore = globalThis as typeof globalThis & {
  __liveScoreBenchmarkStore?: Map<string, BenchmarkSession>;
};

function getStore() {
  globalBenchmarkStore.__liveScoreBenchmarkStore ??= new Map();
  return globalBenchmarkStore.__liveScoreBenchmarkStore;
}

function clientKey(provider: BenchmarkProvider, subscriberId: string) {
  return `${provider}:${subscriberId}`;
}

export function createBenchmarkSession(sessionId: string, clients: Array<{ provider: BenchmarkProvider; subscriberId: string }>) {
  const expectedClients = new Set(clients.map(({ provider, subscriberId }) => clientKey(provider, subscriberId)));
  const session: BenchmarkSession = {
    createdAt: new Date().toISOString(),
    expectedClients,
    readyClients: new Set(),
    events: new Map(),
    receipts: new Map()
  };
  getStore().set(sessionId, session);
  return benchmarkReport(sessionId);
}

export function markBenchmarkClientReady(sessionId: string, provider: BenchmarkProvider, subscriberId: string) {
  const session = getStore().get(sessionId);
  if (!session || !session.expectedClients.has(clientKey(provider, subscriberId))) return;
  session.readyClients.add(clientKey(provider, subscriberId));
}

export function registerBenchmarkEvent(sessionId: string, event: BenchmarkEvent) {
  const session = getStore().get(sessionId);
  if (!session) return;
  session.events.set(event.id, event);
}

export function recordBenchmarkReceipt(sessionId: string, provider: BenchmarkProvider, subscriberId: string, eventId: string, receivedAt: number) {
  const session = getStore().get(sessionId);
  const key = clientKey(provider, subscriberId);
  if (!session || !session.expectedClients.has(key)) return;
  session.receipts.set(`${key}:${eventId}`, { clientKey: key, provider, subscriberId, eventId, receivedAt });
}

function percentile(values: number[], percentileValue: number) {
  if (values.length === 0) return null;
  const index = Math.min(values.length - 1, Math.ceil((percentileValue / 100) * values.length) - 1);
  return values.toSorted((left, right) => left - right)[index];
}

export function benchmarkReport(sessionId: string) {
  const session = getStore().get(sessionId);
  if (!session) return null;
  const providers: BenchmarkProvider[] = ["rtdb", "firestore", "sse"];
  const events = [...session.events.values()];

  return {
    sessionId,
    createdAt: session.createdAt,
    expectedClients: session.expectedClients.size,
    readyClients: session.readyClients.size,
    readyClientKeys: [...session.readyClients].toSorted(),
    eventCount: events.length,
    providers: Object.fromEntries(providers.map((provider) => {
      const expectedClients = [...session.expectedClients].filter((key) => key.startsWith(`${provider}:`));
      const receipts = [...session.receipts.values()].filter((receipt) => receipt.provider === provider && session.events.has(receipt.eventId));
      const latencies = receipts
        .map((receipt) => receipt.receivedAt - (session.events.get(receipt.eventId)?.createdAt ?? receipt.receivedAt))
        .filter((latency) => latency >= 0);
      const expectedDeliveries = expectedClients.length * events.length;
      return [provider, {
        expectedClients: expectedClients.length,
        receivedDeliveries: receipts.length,
        expectedDeliveries,
        deliveryRate: expectedDeliveries === 0 ? 0 : Number(((receipts.length / expectedDeliveries) * 100).toFixed(2)),
        latencyMs: {
          min: latencies.length ? Math.min(...latencies) : null,
          p50: percentile(latencies, 50),
          p95: percentile(latencies, 95),
          max: latencies.length ? Math.max(...latencies) : null
        }
      }];
    })),
    webhookDurationMs: events.map((event) => event.webhookDurationMs),
    complete: events.length > 0 && [...session.expectedClients].every((key) => events.every((event) => session.receipts.has(`${key}:${event.id}`)))
  };
}

export function firebaseBenchmarkConfiguration() {
  return {
    rtdb: Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY
      && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
      && process.env.NEXT_PUBLIC_FIREBASE_APP_ID
      && process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL
      && process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    ),
    firestore: Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY
      && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
      && process.env.NEXT_PUBLIC_FIREBASE_APP_ID
      && process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    )
  };
}