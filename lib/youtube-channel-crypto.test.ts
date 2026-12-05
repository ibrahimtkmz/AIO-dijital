import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decryptChannelStore, deriveChannelStoreKey, encryptChannelStore } from "./youtube-channel-crypto";

describe("channel store encryption", () => {
  it("round-trips the payload and hides the refresh token", () => {
    const token = "super-secret-refresh-token";
    const key = deriveChannelStoreKey("client-secret");
    const payload = JSON.stringify({ refreshToken: token });
    const encrypted = encryptChannelStore(payload, key);
    assert.equal(encrypted.includes(token), false);
    assert.equal(decryptChannelStore(encrypted, key), payload);
    assert.throws(() => decryptChannelStore(encrypted, deriveChannelStoreKey("other-secret")));
  });

  it("rejects a tampered payload", () => {
    const key = deriveChannelStoreKey("client-secret");
    const encrypted = encryptChannelStore("{}", key);
    const flipped = encrypted.slice(0, -1) + (encrypted.endsWith("a") ? "b" : "a");
    assert.throws(() => decryptChannelStore(flipped, key));
  });
});
