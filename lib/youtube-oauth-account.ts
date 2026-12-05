export type GoogleAccountClaims = {
  sub?: string;
  email?: string;
};

function cleanEmail(value: unknown) {
  if (typeof value !== "string") return undefined;
  const email = value.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return undefined;
  return email;
}

function cleanSub(value: unknown) {
  if (typeof value !== "string") return undefined;
  const sub = value.trim();
  if (!sub || sub.length > 255) return undefined;
  return sub;
}

export function readGoogleIdClaims(idToken: string | undefined): GoogleAccountClaims {
  if (!idToken) return {};
  const payload = idToken.split(".")[1];
  if (!payload) return {};
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };
    const sub = cleanSub(claims.sub);
    const email = claims.email_verified === false ? undefined : cleanEmail(claims.email);
    return { ...(sub ? { sub } : {}), ...(email ? { email } : {}) };
  } catch {
    return {};
  }
}

export function grantedScopeAllowsUpload(scope: string | undefined) {
  if (!scope) return true;
  return scope.split(/\s+/).includes("https://www.googleapis.com/auth/youtube.upload");
}
