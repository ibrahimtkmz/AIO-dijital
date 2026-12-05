import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createYoutubeAuthUrl } from "./youtube";

describe("YouTube OAuth URL", () => {
  it("asks Google to show the account chooser and the consent screen", () => {
    process.env.YOUTUBE_CLIENT_ID = "test-client";
    process.env.NEXT_PUBLIC_APP_URL = "https://aio-dijital.vercel.app";
    const url = new URL(createYoutubeAuthUrl("state-token"));
    assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("prompt"), "select_account consent");
    assert.equal(url.searchParams.get("access_type"), "offline");
    assert.equal(url.searchParams.get("include_granted_scopes"), "false");
    assert.equal(url.searchParams.get("login_hint"), null);
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("hl"), "tr");
    assert.equal(url.searchParams.get("redirect_uri"), "https://aio-dijital.vercel.app/api/youtube/callback");
    const scope = url.searchParams.get("scope") || "";
    assert.match(scope, /youtube\.upload/);
    assert.match(scope, /youtube\.readonly/);
    assert.match(scope, /(^|\s)openid(\s|$)/);
    assert.match(scope, /(^|\s)email(\s|$)/);
  });
});
