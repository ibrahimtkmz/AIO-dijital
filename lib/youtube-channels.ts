import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { getYoutubeChannel } from "@/lib/youtube";
import { decryptChannelStore, deriveChannelStoreKey, encryptChannelStore } from "@/lib/youtube-channel-crypto";
import {
  type ChannelStoreData,
  type YoutubeChannelStatus,
  YoutubeChannelError,
  buildPublicStatus,
  chooseUploadRefreshToken,
  isYoutubeChannelId,
  clearDefaultChannelRecord,
  disconnectChannelRecord,
  emptyChannelStore,
  parseChannelStore,
  replaceRefreshToken,
  saveChannelRecord,
  setDefaultChannelRecord,
} from "@/lib/youtube-channel-selection";

const STORE_PATH = "youtube/channels.json";

type StoreSnapshot =
  | { state: "ready"; data: ChannelStoreData; etag?: string }
  | { state: "unavailable" | "unreadable"; message: string };

function storeKey() {
  const secret = process.env.YOUTUBE_CLIENT_SECRET;
  if (!secret) throw new YoutubeChannelError("YOUTUBE_CLIENT_SECRET tanımlı değil.", 503);
  return deriveChannelStoreKey(secret);
}

export async function readStoreSnapshot(): Promise<StoreSnapshot> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return {
      state: "unavailable",
      message: "BLOB_READ_WRITE_TOKEN tanımlı değil. Kanallar projedeki özel Blob deposuna kaydedilir.",
    };
  }

  let key: Buffer;
  try {
    key = storeKey();
  } catch (error) {
    return {
      state: "unavailable",
      message: error instanceof Error ? error.message : "Kanal jetonları şifrelenemedi.",
    };
  }

  let result: Awaited<ReturnType<typeof get>>;
  try {
    result = await get(STORE_PATH, { access: "private", token, useCache: false });
  } catch {
    return { state: "unreadable", message: "YouTube kanal deposuna ulaşılamadı." };
  }
  if (!result) return { state: "ready", data: emptyChannelStore() };
  if (result.statusCode !== 200 || !result.stream) {
    return { state: "unreadable", message: "Kayıtlı YouTube kanalları okunamadı." };
  }

  try {
    const text = await new Response(result.stream).text();
    const parsed = parseChannelStore(JSON.parse(decryptChannelStore(text, key)));
    return { state: "ready", data: parsed, etag: result.blob.etag || undefined };
  } catch {
    return {
      state: "unreadable",
      message: "Kayıtlı YouTube kanalları açılamadı. YOUTUBE_CLIENT_SECRET değiştiyse Blob deposundaki youtube/channels.json silinmeden kanallar yeniden bağlanamaz. Mevcut kayıt üzerine yazılmadı.",
    };
  }
}

async function mutateStore(mutator: (store: ChannelStoreData) => ChannelStoreData) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new YoutubeChannelError("BLOB_READ_WRITE_TOKEN tanımlı değil. Kanallar projedeki özel Blob deposuna kaydedilir.", 503);
  }
  const key = storeKey();

  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readStoreSnapshot();
    if (current.state !== "ready") throw new YoutubeChannelError(current.message, 503);
    const next = mutator(current.data);
    try {
      await put(STORE_PATH, encryptChannelStore(JSON.stringify(next), key), {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "text/plain",
        cacheControlMaxAge: 60,
        token,
        ...(current.etag ? { ifMatch: current.etag } : {}),
      });
      return next;
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError && attempt < 2) continue;
      throw new YoutubeChannelError("YouTube kanalları kaydedilemedi.", 503);
    }
  }
  throw new YoutubeChannelError("Kanal listesi aynı anda güncellendi. Yeniden deneyin.", 409);
}

export async function getYoutubeStatus(): Promise<YoutubeChannelStatus> {
  const snapshot = await readStoreSnapshot();
  const environmentConfigured = Boolean(process.env.YOUTUBE_REFRESH_TOKEN);
  let environmentChannel: { id: string; title: string; thumbnailUrl?: string } | null = null;
  let environmentError: string | undefined;
  if (environmentConfigured) {
    try {
      environmentChannel = await getYoutubeChannel();
    } catch (error) {
      environmentError = error instanceof Error ? error.message : "YouTube bağlantısı doğrulanamadı.";
    }
  }
  const ready = snapshot.state === "ready";
  return buildPublicStatus({
    channels: ready ? snapshot.data.channels : [],
    defaultChannelId: ready ? snapshot.data.defaultChannelId : null,
    storageReady: ready,
    storageError: ready ? undefined : snapshot.message,
    environmentConfigured,
    environmentChannel,
    environmentError,
  });
}

export async function saveConnectedChannel(input: {
  id: string;
  title: string;
  thumbnailUrl?: string;
  refreshToken: string;
  accountEmail?: string;
  accountSub?: string;
}) {
  let created = false;
  await mutateStore((store) => {
    created = !store.channels.some((channel) => channel.id === input.id);
    return saveChannelRecord(
      store,
      input,
      Boolean(process.env.YOUTUBE_REFRESH_TOKEN),
      new Date().toISOString(),
    );
  });
  return { created };
}

export async function setDefaultChannel(channelId: string) {
  await mutateStore((store) => setDefaultChannelRecord(store, channelId));
}

export async function clearDefaultChannel() {
  await mutateStore((store) => clearDefaultChannelRecord(store));
}

export async function disconnectChannel(channelId: string) {
  await mutateStore((store) => disconnectChannelRecord(store, channelId));
}

export async function updateStoredRefreshToken(channelId: string, refreshToken: string) {
  await mutateStore((store) => replaceRefreshToken(store, channelId, refreshToken));
}

export async function resolveUploadRefreshToken(requestedChannelId?: string) {
  const requested = requestedChannelId?.trim() || undefined;
  if (requested && !isYoutubeChannelId(requested)) {
    throw new YoutubeChannelError("channelId geçersiz.");
  }

  const snapshot = await readStoreSnapshot();
  if (snapshot.state !== "ready") {
    if (!requested && process.env.YOUTUBE_REFRESH_TOKEN) {
      return { refreshToken: process.env.YOUTUBE_REFRESH_TOKEN, source: "environment" as const, channelId: undefined };
    }
    throw new YoutubeChannelError(snapshot.message, 503);
  }

  let choice = chooseUploadRefreshToken({
    requestedChannelId: requested,
    channels: snapshot.data.channels,
    defaultChannelId: snapshot.data.defaultChannelId,
    environmentRefreshToken: process.env.YOUTUBE_REFRESH_TOKEN,
  });
  if (choice.kind === "lookup-environment") {
    const environmentChannel = await getYoutubeChannel();
    choice = chooseUploadRefreshToken({
      requestedChannelId: requested,
      channels: snapshot.data.channels,
      defaultChannelId: snapshot.data.defaultChannelId,
      environmentRefreshToken: process.env.YOUTUBE_REFRESH_TOKEN,
      environmentChannelId: environmentChannel.id,
    });
  }
  if (choice.kind !== "token") {
    const message = choice.kind === "error" ? choice.error : "YouTube kanalı seçilemedi.";
    if (message === "YOUTUBE_REFRESH_TOKEN tanımlı değil.") throw new Error(message);
    throw new YoutubeChannelError(message);
  }
  return {
    refreshToken: choice.refreshToken,
    channelId: choice.channelId,
    source: choice.source,
  };
}
