import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { createYoutubeAuthUrl } from "@/lib/youtube";
import { oauthResultPage } from "@/lib/youtube-oauth-page";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = randomBytes(24).toString("hex");
    const url = createYoutubeAuthUrl(state);
    const response = NextResponse.redirect(url);
    response.cookies.set("youtube_oauth_state", state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 1800,
      path: "/",
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "YouTube OAuth başlatılamadı.";
    return oauthResultPage("YouTube bağlantısı başlatılamadı", message, 500);
  }
}
