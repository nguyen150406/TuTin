"use client";

import { AlertTriangle, AudioLines, ClipboardCopy, Clapperboard, ImageOff, ImagePlus, Loader2, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { CatalogRes, ListingsRes, VideoScriptRes } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { shrink } from "./listing";
import { Fold, TONE } from "./ui";
import { MUSIC_LABEL, PAL, SHOT_LABEL, type Scene, type Script } from "./video-engine";
import { AiVideoPlayer } from "./video-player";

// Video quảng cáo AI: AI làm phân cảnh (chữ, lời đọc, góc máy, ảnh cảnh, chuyển cảnh, nhạc) → máy chủ lồng tiếng và dựng
// ảnh cảnh từ ảnh sản phẩm thật (Gemini) → trình duyệt ghép video có tiếng (video-engine.ts) và cho tải MP4.

export { drawFrame, loadImg, pickMime, type Script } from "./video-engine";
const KIND_LABEL: Record<Scene["kind"], string> = { mo_dau: "Mở đầu", diem_noi_bat: "Điểm nổi bật", gia: "Giá", keu_goi: "Kêu gọi" };

export function VideoStudio({ shopName, initialSku }: { shopName: string; initialSku?: string | null }) {
  const listings = useApi<ListingsRes>("/niem-yet");
  const catalog = useApi<CatalogRes>("/san-pham/danh-muc");
  const [sku, setSku] = useState(initialSku ?? "");
  const [manual, setManual] = useState({ name: "", price: "", highlights: "" });
  const [photos, setPhotos] = useState<string[] | null>(null);
  const [request, setRequest] = useState("");
  const [duration, setDuration] = useState<15 | 30>(15);
  const [format, setFormat] = useState<"9:16" | "1:1">("9:16");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VideoScriptRes | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const listing = listings.data?.items.find((x) => x.sku === sku);
  const item = catalog.data?.items.find((x) => x.sku === sku);
  // Chưa chọn ảnh riêng → ảnh của niêm yết / ảnh sản phẩm trong danh mục.
  const shown = photos ?? (listing?.image ? [listing.image] : item?.image ? [item.image] : []);
  const choices = [...(listings.data?.items.map((x) => ({ sku: x.sku, label: x.title })) ?? []), ...(catalog.data?.items.filter((x) => !listings.data?.items.some((l) => l.sku === x.sku)).map((x) => ({ sku: x.sku, label: x.name })) ?? [])];

  const product = () => {
    if (listing) {
      const d = listing.draft;
      return { name: d.product_type || listing.title, price_vnd: listing.price_vnd, highlights: (d.highlights ?? []).slice(0, 6), description: String(d.short_description ?? "").slice(0, 1500) };
    }
    if (item) return { name: item.name, price_vnd: item.price_vnd, highlights: [item.category].filter((x): x is string => Boolean(x)), description: "" };
    return { name: manual.name, price_vnd: manual.price ? Number(manual.price) : null, highlights: manual.highlights.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6), description: "" };
  };
  const writeScript = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<VideoScriptRes>("/video", { body: { product: product(), request, duration, format } });
      setRes(r);
      setScript(r.script);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const addPhotos = async (list: FileList | null) => {
    if (!list) return;
    const add: string[] = [];
    for (const f of Array.from(list).slice(0, 5)) if (/^image\/(jpeg|png|webp)$/.test(f.type)) add.push(await shrink(f, 1280, 0.88));
    setPhotos([...shown, ...add].slice(0, 6));
  };
  const setScene = (i: number, patch: Partial<Scene>) => script && setScript({ ...script, scenes: script.scenes.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const total = script?.scenes.reduce((s, x) => s + x.seconds, 0) ?? duration;

  return (
    <div className="space-y-5">
      <Fold id="video-new" title="Video quảng cáo bằng AI" defaultOpen>
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
            <Clapperboard size={22} aria-hidden />
          </span>
          <div className="min-w-[260px] flex-1">
            <h2 className="text-lg font-bold">Video quảng cáo bằng AI</h2>
            <p className="mt-1 text-sm text-ink-soft">Nói AI bạn muốn video thế nào (vui nhộn, sang trọng, nhấn mạnh quà Tết…). AI làm phân cảnh như một đạo diễn: chữ trên màn hình, lời đọc, góc máy; dựng ảnh từng cảnh từ ảnh sản phẩm thật, lồng tiếng tiếng Việt, soạn nhạc nền, thêm chuyển cảnh và phụ đề – rồi xuất MP4 dọc cho TikTok / Reels / Shopee Video.</p>
          </div>
        </div>
        <div className="grid gap-4 @3xl:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="v-sku">
                Sản phẩm
              </label>
              <select
                id="v-sku"
                className="input"
                value={sku}
                onChange={(e) => {
                  setSku(e.target.value);
                  setPhotos(null);
                  setScript(null);
                  setRes(null);
                }}
              >
                <option value="">— Nhập tay —</option>
                {choices.map((x) => (
                  <option key={x.sku} value={x.sku}>
                    {x.label} ({x.sku})
                  </option>
                ))}
              </select>
            </div>
            {!listing && !item && (
              <div className="grid gap-3 @xl:grid-cols-2">
                <div className="@xl:col-span-2">
                  <label className="label" htmlFor="v-name">
                    Tên sản phẩm *
                  </label>
                  <input id="v-name" className="input" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
                </div>
                <div>
                  <label className="label" htmlFor="v-price">
                    Giá (đ)
                  </label>
                  <input id="v-price" className="input" inputMode="numeric" value={manual.price} onChange={(e) => setManual({ ...manual, price: e.target.value.replace(/\D/g, "") })} />
                </div>
                <div className="@xl:col-span-2">
                  <label className="label" htmlFor="v-hl">
                    Điểm nổi bật (mỗi dòng một ý)
                  </label>
                  <textarea id="v-hl" rows={3} className="input" value={manual.highlights} onChange={(e) => setManual({ ...manual, highlights: e.target.value })} />
                </div>
              </div>
            )}
            <div>
              <label className="label" htmlFor="v-req">
                Bạn muốn video thế nào?
              </label>
              <textarea id="v-req" rows={3} className="input" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="VD: Video 15 giây ấm áp cho TikTok, quà biếu Tết sang trọng, giọng nữ nhẹ nhàng" />
            </div>
            <div className="flex flex-wrap gap-3">
              <div>
                <p className="label">Thời lượng</p>
                <div className="flex gap-1 rounded-full bg-cream p-1 text-xs font-semibold">
                  {([15, 30] as const).map((d) => (
                    <button key={d} type="button" aria-pressed={duration === d} onClick={() => setDuration(d)} className={`rounded-full px-3 py-1.5 ${duration === d ? "bg-brand text-white" : "text-ink-soft"}`}>
                      {d} giây
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="label">Khung hình</p>
                <div className="flex gap-1 rounded-full bg-cream p-1 text-xs font-semibold">
                  {(["9:16", "1:1"] as const).map((f) => (
                    <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={`rounded-full px-3 py-1.5 ${format === f ? "bg-brand text-white" : "text-ink-soft"}`}>
                      {f === "9:16" ? "Dọc 9:16" : "Vuông 1:1"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <p className="label">Ảnh sản phẩm thật (tối đa 6) – AI giữ nguyên sản phẩm, chỉ dựng bối cảnh quanh nó</p>
              <div className="flex flex-wrap gap-2">
                {shown.map((p, i) => (
                  <span key={i} className="relative grid h-16 w-16 place-items-center rounded-xl bg-[#eef3f8] text-ink-mute" title={`Ảnh ${i + 1}`}>
                    <ImageOff size={18} aria-hidden />
                    {/* Ảnh shop mẫu chưa tạo (404) → ẩn ảnh vỡ, để lại ô trống gọn gàng. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p} alt={`Ảnh ${i + 1}`} className="absolute inset-0 h-16 w-16 rounded-xl object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                    <button type="button" className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-ink-soft shadow" aria-label={`Bỏ ảnh ${i + 1}`} onClick={() => setPhotos(shown.filter((_, k) => k !== i))}>
                      <Trash2 size={11} />
                    </button>
                  </span>
                ))}
                <button type="button" className="grid h-16 w-16 place-items-center rounded-xl border-2 border-dashed border-line text-ink-mute hover:border-brand/40" onClick={() => file.current?.click()} aria-label="Thêm ảnh">
                  <ImagePlus size={20} />
                </button>
                <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
              </div>
            </div>
            <button type="button" className="btn-primary" disabled={busy || (!listing && !item && manual.name.trim().length < 2)} onClick={writeScript}>
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />} {busy ? "AI đang làm phân cảnh…" : script ? "Làm lại phân cảnh" : "AI làm phân cảnh"}
            </button>
            <p className="text-sm text-ink-mute">Thông tin sản phẩm và yêu cầu của bạn được gửi cho Google Gemini để viết kịch bản. Khi bật Ảnh cảnh AI, một ảnh sản phẩm cũng được gửi cho Google Gemini để vẽ cảnh; video được ghép ngay trên máy bạn.</p>
            {script?.note && (
              <p className={`flex gap-2 rounded-xl border p-3 text-sm ${TONE.info}`}>
                <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden /> {script.note}
              </p>
            )}
            {err && (
              <p className="text-sm text-danger" role="alert">
                {err}
              </p>
            )}
          </div>
          <div className="flex flex-col items-center gap-3">
            {script ? (
              <AiVideoPlayer script={script} photos={shown} shopName={shopName} format={format} file={(listing?.sku ?? item?.sku ?? "san-pham").toLowerCase()} sku={listing?.sku ?? item?.sku ?? null} product={product().name} mode={res?.mode} />
            ) : (
              <div className={`grid place-items-center rounded-2xl border-2 border-dashed border-line p-6 text-center text-xs text-ink-mute ${format === "9:16" ? "h-[480px] w-[270px]" : "h-[340px] w-[340px]"}`}>
                <span>
                  <Clapperboard size={28} className="mx-auto mb-2 text-ink-mute/70" aria-hidden />
                  AI làm phân cảnh xong, video hiện ở đây: ảnh cảnh AI, lồng tiếng, nhạc nền, chuyển cảnh, phụ đề.
                </span>
              </div>
            )}
          </div>
        </div>
      </section>
      </Fold>

      {script && res && (
        <Fold id="video-script" title="Phân cảnh video" defaultOpen>
        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">
              Phân cảnh {res.mode === "ai" ? "do AI viết" : "tự động"} · {script.scenes.length} cảnh · {Math.round(total)} giây · nhạc {MUSIC_LABEL[script.music ?? ""]?.toLowerCase() ?? "ấm áp"}
            </h3>
            <select className="input !w-auto !py-1.5 text-xs" aria-label="Bảng màu" value={script.palette} onChange={(e) => setScript({ ...script, palette: e.target.value })}>
              {Object.entries(PAL).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {res.issues.length > 0 && (
            <div className={`rounded-xl border p-3 text-sm ${TONE.warn}`}>
              <b className="flex items-center gap-1">
                <AlertTriangle size={14} aria-hidden /> Chữ trong video có từ dễ bị sàn phạt:
              </b>
              <ul className="mt-1 list-disc pl-5">
                {res.issues.map((i, k) => (
                  <li key={k}>
                    {i.terms.length ? `“${i.terms.join("”, “")}” – ` : ""}
                    {i.explanation}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ol className="grid gap-3 @2xl:grid-cols-2">
            {script.scenes.map((s, i) => (
              <li key={i} className="rounded-2xl border border-line p-3">
                <p className="mb-2 flex items-center justify-between text-xs text-ink-mute">
                  <b className="text-ink">
                    Cảnh {i + 1} · {KIND_LABEL[s.kind]}
                  </b>
                  <span className="flex items-center gap-1">
                    <input aria-label={`Số giây cảnh ${i + 1}`} className="input !w-16 !px-2 !py-1 text-right text-xs" inputMode="decimal" value={s.seconds} onChange={(e) => setScene(i, { seconds: Math.min(8, Math.max(1, Number(e.target.value.replace(",", ".")) || 1)) })} /> giây
                  </span>
                </p>
                <input aria-label={`Chữ lớn cảnh ${i + 1}`} className="input mb-2 !py-1.5 font-semibold" maxLength={42} value={s.headline} onChange={(e) => setScene(i, { headline: e.target.value })} />
                <input aria-label={`Chữ nhỏ cảnh ${i + 1}`} className="input !py-1.5 text-sm" maxLength={80} value={s.sub} onChange={(e) => setScene(i, { sub: e.target.value })} placeholder="(không có)" />
                <label className="mt-2 flex items-start gap-1.5 text-xs text-ink-mute">
                  <AudioLines size={13} className="mt-2 shrink-0" aria-hidden />
                  <input aria-label={`Lời đọc cảnh ${i + 1}`} className="input !py-1.5 text-xs" maxLength={160} value={s.voice ?? ""} onChange={(e) => setScene(i, { voice: e.target.value })} placeholder="Lời đọc (không có)" />
                </label>
                {s.image_prompt && (
                  <p className="mt-1.5 text-[11px] text-ink-mute" title={s.image_prompt}>
                    <b>{SHOT_LABEL[s.shot ?? ""] ?? "Cảnh"}:</b> {s.image_prompt}
                  </p>
                )}
              </li>
            ))}
          </ol>
          {(script.caption || script.hashtags.length > 0) && (
            <div className="rounded-2xl bg-cream p-3 text-sm">
              <div className="mb-1 flex items-center justify-between">
                <b>Caption đăng kèm</b>
                <button
                  type="button"
                  className="text-xs font-semibold text-brand"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${script.caption}\n${script.hashtags.join(" ")}`).catch(() => {});
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  <ClipboardCopy size={12} className="mr-1 inline" aria-hidden />
                  {copied ? "Đã chép" : "Sao chép"}
                </button>
              </div>
              <p>{script.caption}</p>
              <p className="mt-1 text-brand">{script.hashtags.join(" ")}</p>
            </div>
          )}
        </section>
        </Fold>
      )}
    </div>
  );
}
