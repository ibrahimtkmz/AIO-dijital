import { timingSafeEqual } from "node:crypto";
import { exchangeYoutubeCode, fetchYoutubeChannel } from "@/lib/youtube";
import { saveConnectedChannel } from "@/lib/youtube-channels";
import { isYoutubeChannelError } from "@/lib/youtube-channel-selection";
import { oauthResultPage, redirectToApp } from "@/lib/youtube-oauth-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameState(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie");
  if (!header) return "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return "";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return oauthResultPage("YouTube bağlantısı iptal", `Google OAuth reddedildi: ${error}`);
  }

  const cookieState = readCookie(request, "youtube_oauth_state");
  if (!returnedState || !sameState(returnedState, cookieState)) {
    return oauthResultPage("YouTube bağlantısı başarısız", "OAuth state doğrulaması başarısız. Bağlantıyı yeniden başlatın.");
  }
  if (!code) {
    return oauthResultPage("YouTube bağlantısı başarısız", "Google authorization code göndermedi.");
  }

  try {
    const tokens = await exchangeYoutubeCode(code);
    if (!tokens.refresh_token) {
      return oauthResultPage(
        "YouTube bağlantısı eksik",
        "Google yeni bir refresh token döndürmedi. Hesap seçicide doğru kanalı seçip izin isteğini onaylayın. Gerekirse Google hesap izinlerinden bu uygulamanın erişimini kaldırıp yeniden bağlayın.",
      );
    }

    const channel = await fetchYoutubeChannel(tokens.access_token);
    await saveConnectedChannel({
      id: channel.id,
      title: channel.title,
      thumbnailUrl: channel.thumbnailUrl,
      refreshToken: tokens.refresh_token,
    });

    const flag = channel.count > 1 ? "&coklu=1" : "";
    return redirectToApp(request, `/haber-otomasyonu?bagli=1${flag}`);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "YouTube OAuth callback başarısız.";
    const status = isYoutubeChannelError(caught) ? caught.status : 500;
    return oauthResultPage("YouTube bağlantısı başarısız", message, status);
  }
}
