import { timingSafeEqual } from "node:crypto";
import { exchangeYoutubeCode, fetchYoutubeChannel } from "@/lib/youtube";
import { saveConnectedChannel } from "@/lib/youtube-channels";
import { isYoutubeChannelError } from "@/lib/youtube-channel-selection";
import { grantedScopeAllowsUpload, readGoogleIdClaims } from "@/lib/youtube-oauth-account";
import { oauthAccessDeniedPage, oauthResultPage, redirectToApp } from "@/lib/youtube-oauth-page";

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

function logOauth(fields: Record<string, string | number | boolean | undefined>) {
  const safe: Record<string, string | number | boolean> = { event: "youtube_oauth_callback" };
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) safe[key] = value;
  }
  console.info(JSON.stringify(safe));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    logOauth({ result: "google_error", googleError: error.slice(0, 80) });
    if (error === "access_denied") return oauthAccessDeniedPage();
    if (error === "org_internal") {
      return oauthResultPage(
        "Google bu hesabı engelledi",
        "OAuth uygulaması yalnızca kendi Google Workspace kuruluşundaki hesaplara açık. Farklı bir Gmail için consent screen kullanıcı türü External olmalı.",
      );
    }
    return oauthResultPage("YouTube bağlantısı iptal", `Google OAuth reddedildi: ${error}`);
  }

  const cookieState = readCookie(request, "youtube_oauth_state");
  if (!returnedState || !sameState(returnedState, cookieState)) {
    logOauth({ result: "state_mismatch", hasStateCookie: Boolean(cookieState) });
    return oauthResultPage(
      "YouTube bağlantısı başarısız",
      "OAuth state doğrulaması başarısız. Aynı tarayıcıda Haber Otomasyonu'ndaki bağla düğmesinden yeniden başlatın. Hesap değiştirmek uzun sürdüyse süre dolmuş olabilir.",
    );
  }
  if (!code) {
    logOauth({ result: "missing_code" });
    return oauthResultPage("YouTube bağlantısı başarısız", "Google authorization code göndermedi.");
  }

  try {
    const tokens = await exchangeYoutubeCode(code);
    const account = readGoogleIdClaims(tokens.id_token);
    if (!tokens.refresh_token) {
      logOauth({ result: "missing_refresh_token", hasAccount: Boolean(account.sub) });
      return oauthResultPage(
        "YouTube bağlantısı eksik",
        "Google bu hesap için yeni bir refresh token döndürmedi. Bağlanmak istediğiniz Gmail ile https://myaccount.google.com/permissions adresine girip bu uygulamanın erişimini kaldırın, sonra aynı hesapla yeniden bağlayın. Başka bir Gmail'in iznini ilk hesaptan kaldırmak ikinci hesabı açmaz.",
      );
    }
    if (!grantedScopeAllowsUpload(tokens.scope)) {
      logOauth({ result: "missing_scope", hasAccount: Boolean(account.sub) });
      return oauthResultPage(
        "YouTube izni eksik",
        "Google, YouTube'a yükleme iznini vermedi. İzin ekranında yükleme iznini de işaretleyip yeniden bağlayın.",
      );
    }

    const channel = await fetchYoutubeChannel(tokens.access_token);
    const saved = await saveConnectedChannel({
      id: channel.id,
      title: channel.title,
      thumbnailUrl: channel.thumbnailUrl,
      refreshToken: tokens.refresh_token,
      accountEmail: account.email,
      accountSub: account.sub,
    });
    logOauth({
      result: saved.created ? "created" : "updated",
      channelCount: channel.count,
      hasAccount: Boolean(account.sub),
    });

    const flag = !saved.created ? "bagli=guncellendi" : channel.count > 1 ? "bagli=1&coklu=1" : "bagli=1";
    return redirectToApp(request, `/haber-otomasyonu?${flag}`);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "YouTube OAuth callback başarısız.";
    const status = isYoutubeChannelError(caught) ? caught.status : 500;
    const noChannel = message.includes("YouTube kanalı bulunamadı");
    logOauth({ result: noChannel ? "no_channel" : "error", status });
    if (noChannel) {
      return oauthResultPage(
        "YouTube kanalı yok",
        "Seçilen Google hesabının YouTube kanalı yok. Kanalı olan marka hesabını seçin ya da o Gmail ile youtube.com'a girip kanal oluşturun.",
        status,
      );
    }
    return oauthResultPage("YouTube bağlantısı başarısız", message, status);
  }
}
