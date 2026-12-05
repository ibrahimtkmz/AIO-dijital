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

export function oauthAccessDeniedPage() {
  const response = new NextResponse(
    `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Google bu hesabı engelledi</title>
    <style>body{font-family:Arial,sans-serif;background:#0b1120;color:#ecf2ff;max-width:760px;margin:48px auto;padding:24px;line-height:1.55}a{color:#9eb7ff}code{color:#d5e2ff}</style>
    </head><body><h1>Google bu hesabı engelledi</h1>
    <p>Google <code>access_denied</code> döndürdü. Uygulama kanalı kaydetmedi. Bu, farklı bir Gmail'in reddedilmesinde en sık görülen sonuçtur.</p>
    <ol>
      <li>Google Cloud Console'da bu OAuth istemcisinin projesini açın.</li>
      <li><strong>APIs &amp; Services → OAuth consent screen</strong> bölümünde kullanıcı türü <strong>External</strong> olmalı. Internal yalnızca aynı Workspace kuruluşunu kabul eder.</li>
      <li>Yayın durumu <strong>Testing</strong> ise <strong>Test users</strong> listesine bağlanacak Gmail adresini birebir ekleyin. Aynı Gmail'in marka kanalları zaten çalışır; başka bir e-posta otomatik olarak eklenmez.</li>
      <li>Kaydı yaptıktan sonra gizli pencerede yalnızca o Gmail ile yeniden bağlanın. Doğrulanmamış uygulama uyarısında <strong>Gelişmiş</strong> ve ardından uygulamaya git yalnızca test kullanıcısında çıkar. Ekranda Advanced yoksa ve "Access blocked" yazıyorsa adres hâlâ test kullanıcısı değildir.</li>
      <li>Herhangi bir Gmail'in uyarıyı geçerek bağlanabilmesi için uygulamayı <strong>Publish</strong> etmek gerekir. YouTube yükleme kapsamı hassas olduğu için uyarı, Google doğrulaması tamamlanana kadar kalır.</li>
    </ol>
    <p><a href="/haber-otomasyonu">Haber Otomasyonu'na dön</a></p></body></html>`,
    { status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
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
