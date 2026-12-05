import { NextResponse } from "next/server";

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[char] || char));
}

export function oauthResultPage(title: string, message: string, status = 400) {
  const response = new NextResponse(
    `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
    <style>body{font-family:Arial,sans-serif;background:#0b1120;color:#ecf2ff;max-width:720px;margin:48px auto;padding:24px;line-height:1.55}a{color:#9eb7ff}</style>
    </head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p><a href="/haber-otomasyonu">Haber Otomasyonu'na dön</a></p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
  response.cookies.set("youtube_oauth_state", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}

export function redirectToApp(request: Request, path: string) {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").replace(/\/$/, "");
  const base = configured || new URL(request.url).origin;
  const response = NextResponse.redirect(new URL(path, `${base}/`));
  response.cookies.set("youtube_oauth_state", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}
