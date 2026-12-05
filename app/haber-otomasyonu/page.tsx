"use client";

import { useEffect, useState } from "react";

type Channel = {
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

type Status = {
  connected: boolean;
  channels: Channel[];
  uploadTarget: { id?: string; title?: string; source: "stored" | "environment" | "none" };
  storageReady: boolean;
  storageError?: string;
  environmentError?: string;
  error?: string;
};

function formatWhen(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("tr-TR");
}

export default function Page() {
  const [status, setStatus] = useState<Status | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [channelId, setChannelId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [msg, setMsg] = useState("");

  async function refresh() {
    const response = await fetch("/api/youtube/status", { cache: "no-store" });
    const data = await response.json();
    setStatus(data);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bagli = params.get("bagli");
    if (bagli === "1" || bagli === "guncellendi") {
      setMsg(bagli === "guncellendi"
        ? "Bu YouTube kanalı zaten bağlıydı; jetonu güncellendi. Yeni bir Gmail eklenmediyse hesap seçicide o e-postayı ve kanalın marka hesabını seçin."
        : params.get("coklu") === "1"
          ? "Kanal kaydedildi. Google birden fazla kanal döndürdü. Yanlış kanal bağlandıysa bağlantıyı kesip hesap seçiciden marka hesabını seçerek yeniden bağlayın."
          : "YouTube kanalı kaydedildi.");
      window.history.replaceState({}, "", "/haber-otomasyonu");
    }
    refresh().catch(() => setMsg((current) => current || "Kanal listesi alınamadı."));
  }, []);

  async function mutate(action: "default" | "clear-default" | "disconnect", id?: string) {
    if (action === "disconnect" && id) {
      const channel = status?.channels.find((item) => item.id === id);
      const label = channel?.title || "Bu kanal";
      if (!window.confirm(`${label} bağlantısı kesilsin mi? Kayıtlı yükleme jetonu silinir.`)) return;
    }
    setBusyAction(`${action}:${id || ""}`);
    setMsg("");
    try {
      const response = await fetch("/api/youtube/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, channelId: id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "İşlem başarısız.");
      setStatus(data);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "İşlem başarısız.");
    } finally {
      setBusyAction("");
    }
  }

  async function upload() {
    if (!video) {
      setMsg("Önce MP4 video seç.");
      return;
    }
    setLoading(true);
    setMsg("");
    try {
      const form = new FormData();
      form.append("video", video);
      form.append("title", title || video.name.replace(/\.mp4$/i, ""));
      form.append("description", description);
      if (channelId) form.append("channelId", channelId);
      const response = await fetch("/api/youtube/upload", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Video yüklenemedi.");
      setMsg(`YouTube'a yüklendi: ${data.url || data.videoId}`);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Video yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }

  const target = status?.uploadTarget;
  const hasExplicitDefault = status?.channels.some((channel) => channel.isDefault) ?? false;

  return (
    <main className="page">
      <section className="card hero">
        <p className="tag">AIO Dijital</p>
        <h1>YouTube Video Otomasyonu</h1>
        <p>Manus AI tarafından hazırlanan videoyu API&apos;ye gönder; sistem doğrudan YouTube Shorts olarak yüklesin.</p>
      </section>

      <section className="card" id="youtube-kanallari">
        <h2>YouTube Kanalları</h2>
        <p>
          Birden fazla kanal bağlayabilirsiniz. Bağlarken Google hesap seçici açılır.
          Aynı Gmail'deki marka kanalları bu listeden seçilir. Farklı bir Gmail için seçicide
          &quot;Başka bir hesap kullan&quot; deyin. O adres Google Cloud'da test kullanıcısı değilse
          Google bağlantıyı <code>access_denied</code> ile keser; uygulama kanalı kaydetmez.
        </p>
        {target?.source === "stored" && (
          <p>Kanal seçilmeden yapılan yüklemeler, varsayılan kanal olan <strong>{target.title}</strong> kanalına gider.</p>
        )}
        {target?.source === "environment" && (
          <p>
            Kanal seçilmeden yapılan yüklemeler <code>YOUTUBE_REFRESH_TOKEN</code> ile bağlı otomasyon kanalına gider
            {target.title ? <>: <strong>{target.title}</strong></> : null}.
            Günlük otomasyon bu jetonu kullanmaya devam eder; başka bir kanalı varsayılan yaparsanız o kanala döner.
          </p>
        )}
        {target?.source === "none" && (
          <p>Kanal seçilmeden yükleme yapılamaz. Bir kanal bağlayıp varsayılan yapın veya yüklerken kanal seçin.</p>
        )}
        {status?.storageError && <p className="notice error">{status.storageError}</p>}
        {status?.environmentError && <p className="notice error">{status.environmentError}</p>}
        {!status && <p>Kanallar yükleniyor...</p>}
        {status && status.channels.length === 0 && <p>Henüz bağlı kanal yok.</p>}
        {status && status.channels.length > 0 && (
          <ul className="channelList">
            {status.channels.map((channel) => (
              <li key={`${channel.source}:${channel.id}`}>
                <div className="channelMeta">
                  {channel.thumbnailUrl ? (
                    <img src={channel.thumbnailUrl} alt="" width={40} height={40} />
                  ) : (
                    <span className="channelAvatar" aria-hidden="true">{channel.title.slice(0, 1)}</span>
                  )}
                  <div>
                    <strong>{channel.title}</strong>
                    <div>
                      {channel.isDefault && <span className="badge">Varsayılan</span>}
                      {channel.isUploadTarget && !channel.isDefault && <span className="badge">Yükleme hedefi</span>}
                      {channel.environmentToken && <span className="badge">Otomasyon</span>}
                      {channel.source === "stored" && !channel.environmentToken && <span className="badge">Kayıtlı</span>}
                    </div>
                    <div className="channelId">{channel.id}</div>
                    {channel.accountEmail && <div className="channelId">Google: {channel.accountEmail}</div>}
                    {channel.connectedAt && <small>Bağlandı: {formatWhen(channel.connectedAt)}</small>}
                  </div>
                </div>
                <div className="channelActions">
                  {channel.source === "stored" && !channel.isDefault && (
                    <button type="button" disabled={busyAction !== ""} onClick={() => mutate("default", channel.id)}>
                      Varsayılan yap
                    </button>
                  )}
                  {channel.source === "stored" && channel.isDefault && (
                    <button type="button" className="secondary" disabled={busyAction !== ""} onClick={() => mutate("clear-default")}>
                      Varsayılanı kaldır
                    </button>
                  )}
                  {channel.source === "environment" && hasExplicitDefault && (
                    <button type="button" className="secondary" disabled={busyAction !== ""} onClick={() => mutate("clear-default")}>
                      Otomasyon kanalını kullan
                    </button>
                  )}
                  {channel.disconnectable && (
                    <button type="button" className="danger" disabled={busyAction !== ""} onClick={() => mutate("disconnect", channel.id)}>
                      Bağlantıyı kes
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="actions">
          {status?.storageReady ? (
            <a className="button" href="/api/youtube/auth">Yeni YouTube Kanalı Bağla</a>
          ) : (
            <button type="button" disabled>Yeni YouTube Kanalı Bağla</button>
          )}
        </div>
      </section>

      <section className="card">
        <h2>Video Gönder</h2>
        <form className="form" onSubmit={(event) => { event.preventDefault(); void upload(); }}>
          <label>
            Video
            <input type="file" accept="video/mp4,video/quicktime,video/webm" onChange={(event) => setVideo(event.target.files?.[0] || null)} />
          </label>
          <label>
            Kanal
            <select id="kanal-secimi" value={channelId} onChange={(event) => setChannelId(event.target.value)}>
              <option value="">Otomatik (yükleme hedefi)</option>
              {status?.channels.map((channel) => (
                <option key={`${channel.source}:${channel.id}`} value={channel.id}>
                  {channel.title}{channel.source === "environment" ? " (otomasyon)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            YouTube başlığı
            <input placeholder="YouTube başlığı" value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            Açıklama (opsiyonel)
            <textarea placeholder="Açıklama (opsiyonel)" value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <button type="submit" disabled={loading}>{loading ? "YouTube'a yükleniyor..." : "YouTube'a Yükle"}</button>
        </form>
      </section>

      <section className="card">
        <h2>Manus AI</h2>
        <p><code>POST /api/youtube/upload</code> adresine multipart/form-data ile <code>video</code>, <code>title</code> ve <code>description</code> gönderilebilir. <code>channelId</code> eklenmezse varsayılan kanal, o da yoksa <code>YOUTUBE_REFRESH_TOKEN</code> kanalı kullanılır.</p>
        <p><code>POST /api/manus/youtube</code> isteği kanal seçmez; her zaman <code>YOUTUBE_REFRESH_TOKEN</code> kullanır. API erişimi <code>MANUS_WEBHOOK_SECRET</code> ile korunur.</p>
      </section>
      {msg && <p id="durum-mesaji" className={/^(YouTube'a yüklendi|YouTube kanalı|Kanal kaydedildi|Bu YouTube)/.test(msg) ? "notice" : "notice error"} role="status">{msg}</p>}
    </main>
  );
}
