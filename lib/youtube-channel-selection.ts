export class YoutubeChannelError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "YoutubeChannelError";
    this.status = status;
  }
}

export function isYoutubeChannelError(error: unknown): error is YoutubeChannelError {
  return error instanceof YoutubeChannelError
    || (error instanceof Error && error.name === "YoutubeChannelError" && "status" in error);
}

const CHANNEL_ID = /^[A-Za-z0-9_-]{6,64}$/;
export const MAX_YOUTUBE_CHANNELS = 25;

export function isYoutubeChannelId(value: string) {
  return CHANNEL_ID.test(value);
}

export function safeThumbnail(url?: string) {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export type StoredChannel = {
  id: string;
  title: string;
  thumbnailUrl?: string;
  refreshToken: string;
  connectedAt: string;
  accountEmail?: string;
  accountSub?: string;
};

export type ChannelStoreData = {
  v: 1;
  channels: StoredChannel[];
  defaultChannelId: string | null;
};

export function emptyChannelStore(): ChannelStoreData {
  return { v: 1, channels: [], defaultChannelId: null };
}

export function parseChannelStore(value: unknown): ChannelStoreData {
  if (!value || typeof value !== "object") throw new YoutubeChannelError("Kanal kaydı bozuk.");
  const body = value as { v?: unknown; channels?: unknown; defaultChannelId?: unknown };
  if (body.v !== 1 || !Array.isArray(body.channels)) throw new YoutubeChannelError("Kanal kaydı bozuk.");

  const channels: StoredChannel[] = [];
  for (const item of body.channels) {
    if (!item || typeof item !== "object") throw new YoutubeChannelError("Kanal kaydı bozuk.");
    const channel = item as Record<string, unknown>;
    if (typeof channel.id !== "string" || !isYoutubeChannelId(channel.id)) {
      throw new YoutubeChannelError("Kanal kaydı bozuk.");
    }
    if (typeof channel.title !== "string" || !channel.title.trim()) {
      throw new YoutubeChannelError("Kanal kaydı bozuk.");
    }
    if (typeof channel.refreshToken !== "string" || channel.refreshToken.length < 8 || channel.refreshToken.length > 4096) {
      throw new YoutubeChannelError("Kanal kaydı bozuk.");
    }
    channels.push({
      id: channel.id,
      title: channel.title.trim().slice(0, 150),
      thumbnailUrl: typeof channel.thumbnailUrl === "string" ? safeThumbnail(channel.thumbnailUrl) : undefined,
      refreshToken: channel.refreshToken,
      connectedAt: typeof channel.connectedAt === "string" ? channel.connectedAt : new Date(0).toISOString(),
      accountEmail: typeof channel.accountEmail === "string" && channel.accountEmail.includes("@")
        ? channel.accountEmail.slice(0, 320)
        : undefined,
      accountSub: typeof channel.accountSub === "string" && channel.accountSub.length <= 255
        ? channel.accountSub
        : undefined,
    });
  }

  const unique = new Map<string, StoredChannel>();
  for (const channel of channels) unique.set(channel.id, channel);
  const list = [...unique.values()];
  const defaultChannelId = typeof body.defaultChannelId === "string" && list.some((channel) => channel.id === body.defaultChannelId)
    ? body.defaultChannelId
    : null;
  return { v: 1, channels: list, defaultChannelId };
}

export function saveChannelRecord(
  store: ChannelStoreData,
  input: {
    id: string;
    title: string;
    thumbnailUrl?: string;
    refreshToken: string;
    accountEmail?: string;
    accountSub?: string;
  },
  environmentConfigured: boolean,
  now: string,
): ChannelStoreData {
  if (!isYoutubeChannelId(input.id)) throw new YoutubeChannelError("YouTube kanal kimliği geçersiz.");
  if (!input.refreshToken.trim()) throw new YoutubeChannelError("Google refresh token döndürmedi.");
  const previous = store.channels.find((channel) => channel.id === input.id);
  if (!previous && store.channels.length >= MAX_YOUTUBE_CHANNELS) {
    throw new YoutubeChannelError("En fazla 25 YouTube kanalı bağlanabilir.");
  }
  const next: StoredChannel = {
    id: input.id,
    title: input.title.trim().slice(0, 150) || "YouTube kanalı",
    thumbnailUrl: safeThumbnail(input.thumbnailUrl),
    refreshToken: input.refreshToken,
    connectedAt: now,
    accountEmail: input.accountEmail || previous?.accountEmail,
    accountSub: input.accountSub || previous?.accountSub,
  };
  const channels = previous
    ? store.channels.map((channel) => channel.id === next.id
      ? { ...next, connectedAt: channel.connectedAt }
      : channel)
    : [...store.channels, next];
  let defaultChannelId = store.defaultChannelId && channels.some((channel) => channel.id === store.defaultChannelId)
    ? store.defaultChannelId
    : null;
  if (!defaultChannelId && !environmentConfigured && channels.length === 1) {
    defaultChannelId = channels[0].id;
  }
  return { v: 1, channels, defaultChannelId };
}

export function setDefaultChannelRecord(store: ChannelStoreData, channelId: string): ChannelStoreData {
  if (!isYoutubeChannelId(channelId) || !store.channels.some((channel) => channel.id === channelId)) {
    throw new YoutubeChannelError("Bu kanal kayıtlı değil. Önce kanalı bağlayın.");
  }
  return { ...store, defaultChannelId: channelId };
}

export function clearDefaultChannelRecord(store: ChannelStoreData): ChannelStoreData {
  return { ...store, defaultChannelId: null };
}

export function disconnectChannelRecord(store: ChannelStoreData, channelId: string): ChannelStoreData {
  if (!store.channels.some((channel) => channel.id === channelId)) {
    throw new YoutubeChannelError("Bu kanal kayıtlı değil.");
  }
  return {
    v: 1,
    channels: store.channels.filter((channel) => channel.id !== channelId),
    defaultChannelId: store.defaultChannelId === channelId ? null : store.defaultChannelId,
  };
}

export function replaceRefreshToken(store: ChannelStoreData, channelId: string, refreshToken: string): ChannelStoreData {
  return {
    ...store,
    channels: store.channels.map((channel) => channel.id === channelId ? { ...channel, refreshToken } : channel),
  };
}

export type UploadTokenChoice =
  | { kind: "token"; refreshToken: string; channelId?: string; source: "stored" | "environment" }
  | { kind: "lookup-environment" }
  | { kind: "error"; error: string };

export function chooseUploadRefreshToken(input: {
  requestedChannelId?: string;
  channels: Array<Pick<StoredChannel, "id" | "refreshToken">>;
  defaultChannelId: string | null;
  environmentRefreshToken?: string;
  environmentChannelId?: string;
}): UploadTokenChoice {
  const requested = input.requestedChannelId?.trim() || undefined;
  if (requested) {
    const stored = input.channels.find((channel) => channel.id === requested);
    if (stored) {
      return { kind: "token", refreshToken: stored.refreshToken, channelId: stored.id, source: "stored" };
    }
    if (input.environmentRefreshToken && input.environmentChannelId === requested) {
      return { kind: "token", refreshToken: input.environmentRefreshToken, source: "environment" };
    }
    if (input.environmentRefreshToken && input.environmentChannelId === undefined) {
      return { kind: "lookup-environment" };
    }
    return { kind: "error", error: "Seçilen YouTube kanalı bağlı değil." };
  }

  if (input.defaultChannelId) {
    const selected = input.channels.find((channel) => channel.id === input.defaultChannelId);
    if (selected) {
      return { kind: "token", refreshToken: selected.refreshToken, channelId: selected.id, source: "stored" };
    }
  }
  if (input.environmentRefreshToken) {
    return { kind: "token", refreshToken: input.environmentRefreshToken, source: "environment" };
  }
  if (input.channels.length > 0) {
    return { kind: "error", error: "Varsayılan YouTube kanalı seçilmedi." };
  }
  return { kind: "error", error: "YOUTUBE_REFRESH_TOKEN tanımlı değil." };
}

export type PublicYoutubeChannel = {
  id: string;
  title: string;
  thumbnailUrl?: string;
  connectedAt?: string;
  source: "stored" | "environment";
  isDefault: boolean;
  isUploadTarget: boolean;
  disconnectable: boolean;
  environmentToken: boolean;
  accountEmail?: string;
};

export type YoutubeChannelStatus = {
  connected: boolean;
  channel?: { id: string; title: string; thumbnailUrl?: string };
  channels: PublicYoutubeChannel[];
  defaultChannelId: string | null;
  uploadTarget: { id?: string; title?: string; source: "stored" | "environment" | "none" };
  storageReady: boolean;
  storageError?: string;
  environmentError?: string;
  error?: string;
};

export function buildPublicStatus(input: {
  channels: StoredChannel[];
  defaultChannelId: string | null;
  storageReady: boolean;
  storageError?: string;
  environmentConfigured: boolean;
  environmentChannel?: { id: string; title: string; thumbnailUrl?: string } | null;
  environmentError?: string;
}): YoutubeChannelStatus {
  const stored = input.storageReady ? input.channels : [];
  const defaultChannelId = input.storageReady && input.defaultChannelId && stored.some((channel) => channel.id === input.defaultChannelId)
    ? input.defaultChannelId
    : null;
  const explicit = defaultChannelId ? stored.find((channel) => channel.id === defaultChannelId) : undefined;
  const environmentId = input.environmentChannel?.id;
  const uploadSource: YoutubeChannelStatus["uploadTarget"]["source"] = explicit
    ? "stored"
    : input.environmentConfigured
      ? "environment"
      : "none";

  const channels: PublicYoutubeChannel[] = [...stored]
    .sort((left, right) => right.connectedAt.localeCompare(left.connectedAt))
    .map((channel) => ({
      id: channel.id,
      title: channel.title,
      thumbnailUrl: channel.thumbnailUrl,
      connectedAt: channel.connectedAt,
      source: "stored" as const,
      isDefault: channel.id === defaultChannelId,
      isUploadTarget: explicit ? channel.id === explicit.id : false,
      disconnectable: true,
      environmentToken: channel.id === environmentId,
      accountEmail: channel.accountEmail,
    }));

  if (input.environmentChannel && !channels.some((channel) => channel.id === input.environmentChannel?.id)) {
    channels.push({
      id: input.environmentChannel.id,
      title: input.environmentChannel.title,
      thumbnailUrl: safeThumbnail(input.environmentChannel.thumbnailUrl),
      source: "environment",
      isDefault: false,
      isUploadTarget: uploadSource === "environment",
      disconnectable: false,
      environmentToken: true,
    });
  } else if (uploadSource === "environment" && environmentId) {
    for (const channel of channels) {
      if (channel.id === environmentId) channel.isUploadTarget = true;
    }
  }

  const target = channels.find((channel) => channel.isUploadTarget);
  const uploadTarget: YoutubeChannelStatus["uploadTarget"] = target
    ? { id: target.id, title: target.title, source: uploadSource }
    : { source: uploadSource };
  const legacyChannel = target ? { id: target.id, title: target.title, thumbnailUrl: target.thumbnailUrl } : undefined;
  const nothingConnected = channels.length === 0 && !legacyChannel;

  return {
    connected: !nothingConnected,
    channel: legacyChannel,
    channels,
    defaultChannelId,
    uploadTarget,
    storageReady: input.storageReady,
    storageError: input.storageReady ? undefined : input.storageError,
    environmentError: input.environmentError,
    error: nothingConnected
      ? input.environmentError || (input.environmentConfigured ? "Kanal bağlı değil." : "YOUTUBE_REFRESH_TOKEN tanımlı değil.")
      : undefined,
  };
}
