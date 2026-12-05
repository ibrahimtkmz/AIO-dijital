import { NextResponse } from "next/server";
import { clearDefaultChannel, disconnectChannel, getYoutubeStatus, setDefaultChannel } from "@/lib/youtube-channels";
import { isYoutubeChannelError, isYoutubeChannelId } from "@/lib/youtube-channel-selection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = body && typeof body === "object" ? (body as { action?: unknown }).action : undefined;
  const channelId = body && typeof body === "object" && typeof (body as { channelId?: unknown }).channelId === "string"
    ? (body as { channelId: string }).channelId.trim()
    : "";

  try {
    if (action === "default") {
      if (!isYoutubeChannelId(channelId)) {
        return NextResponse.json({ error: "channelId geçersiz." }, { status: 400 });
      }
      await setDefaultChannel(channelId);
    } else if (action === "clear-default") {
      await clearDefaultChannel();
    } else if (action === "disconnect") {
      if (!isYoutubeChannelId(channelId)) {
        return NextResponse.json({ error: "channelId geçersiz." }, { status: 400 });
      }
      await disconnectChannel(channelId);
    } else {
      return NextResponse.json({ error: "Bilinmeyen işlem." }, { status: 400 });
    }
    return NextResponse.json(await getYoutubeStatus(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Kanal işlemi başarısız.";
    const status = isYoutubeChannelError(error) ? error.status : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
