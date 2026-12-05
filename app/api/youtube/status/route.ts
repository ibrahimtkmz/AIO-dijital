import { NextResponse } from "next/server";
import { getYoutubeStatus } from "@/lib/youtube-channels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const status = await getYoutubeStatus();
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
