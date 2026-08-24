import { NextResponse } from "next/server";
import {
  benchmarkReport,
  createBenchmarkSession,
  firebaseBenchmarkConfiguration,
  markBenchmarkClientReady,
  recordBenchmarkReceipt,
  registerBenchmarkEvent,
  type BenchmarkProvider
} from "@/lib/benchmark";

export const dynamic = "force-dynamic";

const providers = new Set<BenchmarkProvider>(["rtdb", "firestore", "sse"]);

function isProvider(value: unknown): value is BenchmarkProvider {
  return typeof value === "string" && providers.has(value as BenchmarkProvider);
}

export function GET(request: Request) {
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!sessionId) return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  const report = benchmarkReport(sessionId);
  if (!report) return NextResponse.json({ error: "Benchmark session was not found" }, { status: 404 });
  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const body = await request.json() as Record<string, unknown>;
  const action = body.action;
  const sessionId = body.sessionId;
  if (typeof sessionId !== "string" || sessionId.length === 0) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }

  if (action === "create") {
    const clients = Array.isArray(body.clients) ? body.clients : [];
    const validClients = clients.flatMap((client) => {
      if (!client || typeof client !== "object") return [];
      const { provider, subscriberId } = client as Record<string, unknown>;
      return isProvider(provider) && typeof subscriberId === "string" ? [{ provider, subscriberId }] : [];
    });
    if (validClients.length === 0 || validClients.length !== clients.length) {
      return NextResponse.json({ error: "clients must contain a provider and subscriberId" }, { status: 400 });
    }
    return NextResponse.json({ report: createBenchmarkSession(sessionId, validClients), firebase: firebaseBenchmarkConfiguration() });
  }

  const provider = body.provider;
  const subscriberId = body.subscriberId;
  if (!isProvider(provider) || typeof subscriberId !== "string") {
    return NextResponse.json({ error: "provider and subscriberId are required" }, { status: 400 });
  }

  if (action === "ready") {
    markBenchmarkClientReady(sessionId, provider, subscriberId);
    return NextResponse.json({ ok: true });
  }

  if (action === "receipt") {
    if (typeof body.eventId !== "string" || typeof body.receivedAt !== "number") {
      return NextResponse.json({ error: "eventId and receivedAt are required" }, { status: 400 });
    }
    recordBenchmarkReceipt(sessionId, provider, subscriberId, body.eventId, body.receivedAt);
    return NextResponse.json({ ok: true });
  }

  if (action === "event") {
    if (typeof body.eventId !== "string" || typeof body.createdAt !== "number" || typeof body.webhookDurationMs !== "number") {
      return NextResponse.json({ error: "eventId, createdAt and webhookDurationMs are required" }, { status: 400 });
    }
    registerBenchmarkEvent(sessionId, { id: body.eventId, createdAt: body.createdAt, webhookDurationMs: body.webhookDurationMs });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown benchmark action" }, { status: 400 });
}