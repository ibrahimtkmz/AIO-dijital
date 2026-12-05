import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPublicStatus,
  chooseUploadRefreshToken,
  clearDefaultChannelRecord,
  disconnectChannelRecord,
  emptyChannelStore,
  parseChannelStore,
  saveChannelRecord,
  setDefaultChannelRecord,
  type StoredChannel,
} from "./youtube-channel-selection";

const STORED = "UCstoreddefault00000000001";
const OTHER = "UCotherchannel000000000001";
const ENV = "UCenvchannel00000000000001";
const SECRET = "stored-default-refresh-token";
const OTHER_SECRET = "other-channel-refresh-token";

function channel(id: string, refreshToken: string, connectedAt: string): StoredChannel {
  return { id, title: id, thumbnailUrl: "https://example.com/a.png", refreshToken, connectedAt };
}

describe("saveChannelRecord", () => {
  it("does not override the environment token until a default is chosen", () => {
    const saved = saveChannelRecord(emptyChannelStore(), {
      id: STORED,
      title: "Kayıtlı kanal",
      thumbnailUrl: "https://yt3.ggpht.com/x",
      refreshToken: SECRET,
    }, true, "2026-12-05T00:00:00.000Z");
    assert.equal(saved.defaultChannelId, null);
    assert.equal(saved.channels[0].refreshToken, SECRET);
  });

  it("makes the first channel the default when no environment token exists", () => {
    const saved = saveChannelRecord(emptyChannelStore(), {
      id: STORED,
      title: "İlk kanal",
      refreshToken: SECRET,
    }, false, "2026-12-05T00:00:00.000Z");
    assert.equal(saved.defaultChannelId, STORED);
  });

  it("adds a second channel instead of replacing the first Google account", () => {
    const first = saveChannelRecord(emptyChannelStore(), {
      id: STORED,
      title: "İlk",
      refreshToken: SECRET,
      accountEmail: "first@example.com",
    }, true, "2026-01-01T00:00:00.000Z");
    const second = saveChannelRecord(first, {
      id: OTHER,
      title: "İkinci",
      refreshToken: OTHER_SECRET,
      accountEmail: "second@example.com",
    }, true, "2026-02-01T00:00:00.000Z");
    assert.deepEqual(second.channels.map((channel) => channel.accountEmail), ["first@example.com", "second@example.com"]);
    assert.equal(second.channels[0].refreshToken, SECRET);
  });

  it("updates a reconnected channel without moving the default", () => {
    const initial = saveChannelRecord(emptyChannelStore(), {
      id: STORED,
      title: "Eski",
      refreshToken: SECRET,
    }, false, "2026-01-01T00:00:00.000Z");
    const next = saveChannelRecord(initial, {
      id: STORED,
      title: "Yeni",
      refreshToken: "rotated-refresh-token",
    }, false, "2026-12-05T00:00:00.000Z");
    assert.equal(next.channels.length, 1);
    assert.equal(next.channels[0].title, "Yeni");
    assert.equal(next.channels[0].refreshToken, "rotated-refresh-token");
    assert.equal(next.channels[0].connectedAt, "2026-01-01T00:00:00.000Z");
    assert.equal(next.defaultChannelId, STORED);
  });

  it("drops non-https thumbnails", () => {
    const saved = saveChannelRecord(emptyChannelStore(), {
      id: STORED,
      title: "Kanal",
      thumbnailUrl: "javascript:alert(1)",
      refreshToken: SECRET,
    }, true, "2026-12-05T00:00:00.000Z");
    assert.equal(saved.channels[0].thumbnailUrl, undefined);
  });
});

describe("default and disconnect", () => {
  const store = {
    v: 1 as const,
    channels: [
      channel(STORED, SECRET, "2026-01-01T00:00:00.000Z"),
      channel(OTHER, OTHER_SECRET, "2026-02-01T00:00:00.000Z"),
    ],
    defaultChannelId: STORED,
  };

  it("sets and clears the default", () => {
    assert.equal(setDefaultChannelRecord(store, OTHER).defaultChannelId, OTHER);
    assert.equal(clearDefaultChannelRecord(store).defaultChannelId, null);
    assert.throws(() => setDefaultChannelRecord(store, ENV), /kayıtlı değil/);
  });

  it("removes only the selected channel and clears a matching default", () => {
    const removed = disconnectChannelRecord(store, STORED);
    assert.deepEqual(removed.channels.map((item) => item.id), [OTHER]);
    assert.equal(removed.defaultChannelId, null);
    const kept = disconnectChannelRecord(store, OTHER);
    assert.equal(kept.defaultChannelId, STORED);
  });
});

describe("chooseUploadRefreshToken", () => {
  const channels = [
    { id: STORED, refreshToken: SECRET },
    { id: OTHER, refreshToken: OTHER_SECRET },
  ];

  it("keeps an unscoped upload on the environment token when no default is chosen", () => {
    const choice = chooseUploadRefreshToken({
      channels,
      defaultChannelId: null,
      environmentRefreshToken: "env-refresh-token",
    });
    assert.deepEqual(choice, { kind: "token", refreshToken: "env-refresh-token", source: "environment" });
  });

  it("uses the chosen default for an unscoped upload", () => {
    const choice = chooseUploadRefreshToken({
      channels,
      defaultChannelId: OTHER,
      environmentRefreshToken: "env-refresh-token",
    });
    assert.deepEqual(choice, { kind: "token", refreshToken: OTHER_SECRET, channelId: OTHER, source: "stored" });
  });

  it("falls back to the environment token when the default channel is missing", () => {
    const choice = chooseUploadRefreshToken({
      channels,
      defaultChannelId: "UCmissing0000000000000001",
      environmentRefreshToken: "env-refresh-token",
    });
    assert.equal(choice.kind, "token");
    if (choice.kind === "token") assert.equal(choice.source, "environment");
  });

  it("selects a stored channel by id", () => {
    const choice = chooseUploadRefreshToken({
      requestedChannelId: STORED,
      channels,
      defaultChannelId: OTHER,
      environmentRefreshToken: "env-refresh-token",
      environmentChannelId: ENV,
    });
    assert.deepEqual(choice, { kind: "token", refreshToken: SECRET, channelId: STORED, source: "stored" });
  });

  it("asks for an environment lookup only when the id is not stored", () => {
    const choice = chooseUploadRefreshToken({
      requestedChannelId: ENV,
      channels,
      defaultChannelId: null,
      environmentRefreshToken: "env-refresh-token",
    });
    assert.equal(choice.kind, "lookup-environment");
    const resolved = chooseUploadRefreshToken({
      requestedChannelId: ENV,
      channels,
      defaultChannelId: null,
      environmentRefreshToken: "env-refresh-token",
      environmentChannelId: ENV,
    });
    assert.deepEqual(resolved, { kind: "token", refreshToken: "env-refresh-token", source: "environment" });
  });

  it("uses the historical missing-token error when nothing is connected", () => {
    const choice = chooseUploadRefreshToken({
      channels: [],
      defaultChannelId: null,
    });
    assert.deepEqual(choice, { kind: "error", error: "YOUTUBE_REFRESH_TOKEN tanımlı değil." });
  });

  it("rejects an unknown channel instead of using another token", () => {
    const choice = chooseUploadRefreshToken({
      requestedChannelId: "UCunknown0000000000000001",
      channels,
      defaultChannelId: STORED,
      environmentRefreshToken: "env-refresh-token",
      environmentChannelId: ENV,
    });
    assert.equal(choice.kind, "error");
  });
});

describe("buildPublicStatus", () => {
  it("matches the single environment channel response until a default is stored", () => {
    const status = buildPublicStatus({
      channels: [],
      defaultChannelId: null,
      storageReady: true,
      environmentConfigured: true,
      environmentChannel: { id: ENV, title: "Otomasyon", thumbnailUrl: "https://yt3.ggpht.com/x" },
    });
    assert.equal(status.connected, true);
    assert.equal(status.channel?.id, ENV);
    assert.equal(status.channel?.title, "Otomasyon");
    assert.equal(status.uploadTarget.source, "environment");
    assert.equal(status.channels.length, 1);
    assert.equal(status.channels[0].disconnectable, false);
    assert.equal(status.error, undefined);
  });

  it("never returns a refresh token", () => {
    const status = buildPublicStatus({
      channels: [channel(STORED, SECRET, "2026-12-05T00:00:00.000Z")],
      defaultChannelId: STORED,
      storageReady: true,
      environmentConfigured: true,
      environmentChannel: { id: ENV, title: "Otomasyon", thumbnailUrl: "https://yt3.ggpht.com/y" },
    });
    const encoded = JSON.stringify(status);
    assert.equal(encoded.includes(SECRET), false);
    assert.equal(encoded.includes("refreshToken"), false);
    assert.equal(status.uploadTarget.id, STORED);
    assert.equal(status.channels.find((item) => item.id === ENV)?.source, "environment");
  });

  it("keeps the legacy not-connected error when the environment token is missing", () => {
    const status = buildPublicStatus({
      channels: [],
      defaultChannelId: null,
      storageReady: true,
      environmentConfigured: false,
      environmentChannel: null,
    });
    assert.equal(status.connected, false);
    assert.equal(status.error, "YOUTUBE_REFRESH_TOKEN tanımlı değil.");
  });
});

describe("parseChannelStore", () => {
  it("ignores a default that points at a missing channel", () => {
    const parsed = parseChannelStore({
      v: 1,
      channels: [channel(STORED, SECRET, "2026-01-01T00:00:00.000Z")],
      defaultChannelId: OTHER,
    });
    assert.equal(parsed.defaultChannelId, null);
  });

  it("rejects a store that is not version 1", () => {
    assert.throws(() => parseChannelStore({ v: 2, channels: [] }), /bozuk/);
  });
});
