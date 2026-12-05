import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { grantedScopeAllowsUpload, readGoogleIdClaims } from "./youtube-oauth-account";

function idToken(payload: object) {
  return `aaa.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.sig`;
}

describe("Google account claims", () => {
  it("reads the account id and email without using the signature", () => {
    const claims = readGoogleIdClaims(idToken({
      sub: "account-b",
      email: "Second.User@gmail.com",
      email_verified: true,
    }));
    assert.equal(claims.sub, "account-b");
    assert.equal(claims.email, "second.user@gmail.com");
  });

  it("ignores an unverified email and a broken token", () => {
    assert.deepEqual(readGoogleIdClaims(idToken({ sub: "account-b", email: "a@b.com", email_verified: false })), {
      sub: "account-b",
    });
    assert.deepEqual(readGoogleIdClaims("not-a-token"), {});
    assert.deepEqual(readGoogleIdClaims(undefined), {});
  });

  it("rejects a token that did not grant YouTube upload", () => {
    assert.equal(grantedScopeAllowsUpload(undefined), true);
    assert.equal(grantedScopeAllowsUpload("openid email https://www.googleapis.com/auth/youtube.upload"), true);
    assert.equal(grantedScopeAllowsUpload("openid email"), false);
  });
});
