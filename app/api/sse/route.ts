import { getSseBus, sseEncoder } from "@/lib/sse-bus";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const bus = getSseBus();
  const encoder = sseEncoder();
  const matchId = new URL(request.url).searchParams.get("matchId") ?? "demo-match";
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const client = { controller, matchId };
      bus.clients.add(client);
      controller.enqueue(encoder.encode("event: connected\ndata: {}\n\n"));
      const latest = bus.latestByMatch.get(matchId);
      if (latest) controller.enqueue(encoder.encode(`event: score\ndata: ${JSON.stringify(latest)}\n\n`));
      request.signal.addEventListener("abort", () => bus.clients.delete(client), { once: true });
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    }
  });
}
