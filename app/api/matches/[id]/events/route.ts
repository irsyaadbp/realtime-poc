import { NextResponse } from "next/server";
import { listScoreEvents } from "@/lib/database";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: matchId } = await params;
  return NextResponse.json(await listScoreEvents(matchId));
}
