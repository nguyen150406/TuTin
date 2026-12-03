"use client";

import { AlertTriangle, ClipboardCopy, Clapperboard, Download, ImagePlus, Loader2, Pause, Play, Sparkles, Trash2, Video } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ListingsRes, VideoScriptRes } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { shrink } from "./listing";
import { TONE } from "./ui";

// Video quảng cáo: AI viết kịch bản theo yêu cầu → trình duyệt dựng video từ ảnh sản phẩm (canvas + MediaRecorder).
// Không cần máy chủ dựng video; file tải về là MP4 (nếu trình duyệt hỗ trợ) hoặc WebM.

type Scene = { kind: "mo_dau" | "diem_noi_bat" | "gia" | "keu_goi"; headline: string; sub: string; seconds: number; motion: "zoom_in" | "zoom_out" | "pan_left" | "pan_right" };
export type Script = { title: string; palette: string; scenes: Scene[]; caption: string; hashtags: string[] };
const PAL: Record<string, { name: string; bg1: string; bg2: string; accent: string; ink: string }> = {
  xanh_tin_cay: { name: "Xanh tin cậy", bg1: "#0f2854", bg2: "#1c4d8d", accent: "#bde8f5", ink: "#0f2854" },
  cam_nang_dong: { name: "Cam năng động", bg1: "#9a3412", bg2: "#f97316", accent: "#fde047", ink: "#431407" },
  den_sang_trong: { name: "Đen sang trọng", bg1: "#0b0b0f", bg2: "#2b2b33", accent: "#d4af37", ink: "#0b0b0f" },
  hong_tuoi: { name: "Hồng tươi", bg1: "#9d174d", bg2: "#f472b6", accent: "#fff1f2", ink: "#831843" },
  xanh_la_tu_nhien: { name: "Xanh lá tự nhiên", bg1: "#14532d", bg2: "#16a34a", accent: "#bbf7d0", ink: "#052e16" },
};
const KIND_LABEL: Record<Scene["kind"], string> = { mo_dau: "Mở đầu", diem_noi_bat: "Điểm nổi bật", gia: "Giá", keu_goi: "Kêu gọi" };

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Vẽ một khung hình tại thời điểm t (giây). */
export function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, s: Script, imgs: HTMLImageElement[], font: string, shop: string) {
  const pal = PAL[s.palette] ?? PAL.xanh_tin_cay;
  let start = 0;
  let idx = s.scenes.length - 1;
  for (let i = 0; i < s.scenes.length; i++) {
    if (t < start + s.scenes[i].seconds) {
      idx = i;
      break;
    }
    start += s.scenes[i].seconds;
  }
  if (idx === s.scenes.length - 1) start = s.scenes.slice(0, -1).reduce((a, x) => a + x.seconds, 0);
  const sc = s.scenes[idx];
  const local = Math.min(1, Math.max(0, (t - start) / sc.seconds));
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, pal.bg1);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const img = imgs.length ? imgs[idx % imgs.length] : null;
  const tall = H > W;
  const area = { x: 0, y: 0, w: W, h: tall ? H * 0.64 : H };
  if (img && img.width) {
    const zoom = sc.motion === "zoom_in" ? 1.04 + 0.14 * local : sc.motion === "zoom_out" ? 1.18 - 0.14 * local : 1.14;
    const panX = sc.motion === "pan_left" ? (0.5 - local) * 0.08 * W : sc.motion === "pan_right" ? (local - 0.5) * 0.08 * W : 0;
    const k = Math.max(area.w / img.width, area.h / img.height) * zoom;
    const w = img.width * k;
    const h = img.height * k;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.drawImage(img, area.x + (area.w - w) / 2 + panX, area.y + (area.h - h) / 2, w, h);
    ctx.restore();
  }
  // lớp phủ để chữ dễ đọc + chuyển cảnh
  const ov = ctx.createLinearGradient(0, H * (tall ? 0.38 : 0.3), 0, H);
  ov.addColorStop(0, "rgba(0,0,0,0)");
  ov.addColorStop(tall ? 0.42 : 0.5, pal.bg1 + "e6");
  ov.addColorStop(1, pal.bg1);
  ctx.fillStyle = ov;
  ctx.fillRect(0, 0, W, H);
  if (local < 0.12) {
    ctx.fillStyle = `rgba(0,0,0,${(1 - local / 0.12) * 0.45})`;
    ctx.fillRect(0, 0, W, H);
  }
  // nhãn shop
  ctx.font = `700 ${Math.round(W * 0.032)}px ${font}`;
  const tag = shop.slice(0, 32);
  const tw = ctx.measureText(tag).width + W * 0.06;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  rr(ctx, W * 0.05, W * 0.05, tw, W * 0.065, W * 0.032);
  ctx.fill();
  ctx.fillStyle = pal.ink;
  ctx.textBaseline = "middle";
  ctx.fillText(tag, W * 0.08, W * 0.05 + W * 0.0325);
  // chữ chính
  const a = ease(local * 3.2);
  const dy = (1 - a) * W * 0.05;
  ctx.globalAlpha = a;
  ctx.textBaseline = "alphabetic";
  const big = Math.round(W * (sc.kind === "gia" ? 0.095 : 0.078));
  ctx.font = `800 ${big}px ${font}`;
  const lines = wrap(ctx, sc.headline, W * 0.86);
  let y = H * (tall ? 0.73 : 0.62) + dy - (lines.length - 1) * big * 0.55;
  if (sc.kind === "gia" || sc.kind === "keu_goi") {
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + W * 0.1;
    const bh = lines.length * big * 1.15 + big * 0.55;
    ctx.fillStyle = pal.accent;
    rr(ctx, (W - bw) / 2, y - big * 1.05, bw, bh, big * 0.45);
    ctx.fill();
    ctx.fillStyle = pal.ink;
  } else ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  for (const l of lines) {
    ctx.fillText(l, W / 2, y);
    y += big * 1.15;
  }
  if (sc.sub) {
    const small = Math.round(W * 0.042);
    ctx.font = `500 ${small}px ${font}`;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    let y2 = y + small * (sc.kind === "gia" || sc.kind === "keu_goi" ? 1.1 : 0.4);
    for (const l of wrap(ctx, sc.sub, W * 0.84)) {
      ctx.fillText(l, W / 2, y2);
      y2 += small * 1.3;
    }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
  // thanh tiến trình theo cảnh
  const gap = W * 0.012;
  const segW = (W * 0.9 - gap * (s.scenes.length - 1)) / s.scenes.length;
  s.scenes.forEach((_, i) => {
    const x = W * 0.05 + i * (segW + gap);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    rr(ctx, x, H - W * 0.05, segW, W * 0.008, W * 0.004);
    ctx.fill();
    const fill = i < idx ? 1 : i === idx ? local : 0;
    if (fill) {
      ctx.fillStyle = "#ffffff";
      rr(ctx, x, H - W * 0.05, segW * fill, W * 0.008, W * 0.004);
      ctx.fill();
    }
  });
}

export const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Không đọc được ảnh"));
    i.src = src;
  });
export const pickMime = () => ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";

export function VideoStudio({ shopName, initialSku }: { shopName: string; initialSku?: string | null }) {
  const listings = useApi<ListingsRes>("/niem-yet");
  const [sku, setSku] = useState(initialSku ?? "");
  const [manual, setManual] = useState({ name: "", price: "", highlights: "" });
  const [photos, setPhotos] = useState<string[]>([]);
  const [request, setRequest] = useState("");
  const [duration, setDuration] = useState<15 | 30>(15);
  const [format, setFormat] = useState<"9:16" | "1:1">("9:16");
  const [busy, setBusy] = useState<"script" | "render" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VideoScriptRes | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<{ url: string; ext: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const imgs = useRef<HTMLImageElement[]>([]);
  const raf = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const listing = listings.data?.items.find((x) => x.sku === sku);
  // Chưa thêm ảnh riêng → dùng ảnh của niêm yết đã chọn.
  const shown = photos.length ? photos : listing?.image ? [listing.image] : [];
  useEffect(() => {
    let alive = true;
    Promise.all(shown.map(loadImg))
      .then((x) => {
        if (alive) imgs.current = x;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.join("|")]);
  const W = format === "9:16" ? 720 : 900;
  const H = format === "9:16" ? 1280 : 900;
  const font = useMemo(() => (typeof window === "undefined" ? "sans-serif" : getComputedStyle(document.querySelector(".tm") ?? document.body).fontFamily || "sans-serif"), []);
  const total = script?.scenes.reduce((s, x) => s + x.seconds, 0) ?? duration;

  const draw = (t: number) => {
    const c = canvas.current;
    if (!c || !script) return;
    drawFrame(c.getContext("2d")!, W, H, t, script, imgs.current, font, shopName);
  };
  useEffect(() => {
    draw(0.8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script, format, shown.length]);

  const product = () => {
    if (listing) {
      const d = listing.draft;
      return { name: d.product_type || listing.title, price_vnd: listing.price_vnd, highlights: (d.highlights ?? []).slice(0, 6), description: String(d.short_description ?? "").slice(0, 1500) };
    }
    return { name: manual.name, price_vnd: manual.price ? Number(manual.price) : null, highlights: manual.highlights.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6), description: "" };
  };
  const writeScript = async () => {
    setBusy("script");
    setErr(null);
    setOut(null);
    try {
      const r = await api<VideoScriptRes>("/video", { body: { product: product(), request, duration, format } });
      setRes(r);
      setScript(r.script);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const stop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    setPlaying(false);
  };
  const play = (onEnd?: () => void) => {
    stop();
    setPlaying(true);
    const t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, total - 0.001));
      setProgress(Math.min(1, t / total));
      if (t < total) raf.current = requestAnimationFrame(tick);
      else {
        setPlaying(false);
        raf.current = null;
        onEnd?.();
      }
    };
    raf.current = requestAnimationFrame(tick);
  };
  const render = () => {
    const c = canvas.current;
    if (!c || !script) return;
    const mime = pickMime();
    if (!mime || !c.captureStream) return setErr("Trình duyệt này chưa hỗ trợ ghi video. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.");
    setBusy("render");
    setErr(null);
    if (out) URL.revokeObjectURL(out.url);
    setOut(null);
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: mime.split(";")[0] });
      setOut({ url: URL.createObjectURL(blob), ext: mime.startsWith("video/mp4") ? "mp4" : "webm" });
      setBusy(null);
    };
    rec.start(250);
    play(() => setTimeout(() => rec.stop(), 150));
  };
  const addPhotos = async (list: FileList | null) => {
    if (!list) return;
    const add: string[] = [];
    for (const f of Array.from(list).slice(0, 5)) if (/^image\/(jpeg|png|webp)$/.test(f.type)) add.push(await shrink(f, 1280, 0.88));
    setPhotos([...shown, ...add].slice(0, 6));
  };
  const setScene = (i: number, patch: Partial<Scene>) => script && setScript({ ...script, scenes: script.scenes.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  return (
    <div className="space-y-5">
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand to-mid text-white">
            <Clapperboard size={22} aria-hidden />
          </span>
          <div className="min-w-[260px] flex-1">
            <h2 className="text-lg font-bold">Video quảng cáo bằng AI</h2>
            <p className="mt-1 text-base text-ink-soft">Nói AI bạn muốn video thế nào (vui nhộn, sang trọng, nhấn mạnh giảm giá…). AI viết kịch bản các cảnh, rồi TuTin dựng video dọc cho TikTok / Reels / Shopee Video từ ảnh sản phẩm ngay trên máy bạn và cho tải về.</p>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="v-sku">
                Sản phẩm
              </label>
              <select id="v-sku" className="input" value={sku} onChange={(e) => { setSku(e.target.value); setPhotos([]); }}>
                <option value="">— Nhập tay —</option>
                {listings.data?.items.map((x) => (
                  <option key={x.id} value={x.sku}>
                    {x.title} ({x.sku})
                  </option>
                ))}
              </select>
            </div>
            {!listing && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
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
                <div className="sm:col-span-2">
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
              <textarea id="v-req" rows={3} className="input" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="VD: Video 15 giây vui nhộn cho TikTok, nhấn mạnh quà tặng kèm và giao nhanh, hợp với dân văn phòng" />
            </div>
            <div className="flex flex-wrap gap-3">
              <div>
                <p className="label">Thời lượng</p>
                <div className="flex gap-1 rounded-full bg-cream p-1 text-sm font-semibold">
                  {([15, 30] as const).map((d) => (
                    <button key={d} type="button" aria-pressed={duration === d} onClick={() => setDuration(d)} className={`rounded-full px-3 py-1.5 ${duration === d ? "bg-brand text-white" : "text-ink-soft"}`}>
                      {d} giây
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="label">Khung hình</p>
                <div className="flex gap-1 rounded-full bg-cream p-1 text-sm font-semibold">
                  {(["9:16", "1:1"] as const).map((f) => (
                    <button key={f} type="button" aria-pressed={format === f} onClick={() => setFormat(f)} className={`rounded-full px-3 py-1.5 ${format === f ? "bg-brand text-white" : "text-ink-soft"}`}>
                      {f === "9:16" ? "Dọc 9:16" : "Vuông 1:1"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <p className="label">Ảnh sản phẩm (tối đa 6, ảnh rõ nét sẽ đẹp hơn)</p>
              <div className="flex flex-wrap gap-2">
                {shown.map((p, i) => (
                  <span key={i} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p} alt={`Ảnh ${i + 1}`} className="h-16 w-16 rounded-xl object-cover" />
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
            <button type="button" className="btn-primary" disabled={busy !== null || (!listing && manual.name.trim().length < 2)} onClick={writeScript}>
              {busy === "script" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />} {busy === "script" ? "AI đang viết kịch bản…" : script ? "Viết lại kịch bản" : "AI viết kịch bản"}
            </button>
            <p className="text-sm text-ink-mute">Thông tin sản phẩm và yêu cầu của bạn được gửi cho Google Gemini để viết kịch bản; ảnh chỉ dùng trên máy bạn để dựng video.</p>
            {err && (
              <p className="text-base text-danger" role="alert">
                {err}
              </p>
            )}
          </div>
          <div className="flex flex-col items-center gap-3">
            <div className={`overflow-hidden rounded-2xl bg-cream shadow-card ${format === "9:16" ? "w-[270px]" : "w-[340px]"}`}>
              <canvas ref={canvas} width={W} height={H} className="block h-auto w-full" aria-label="Xem trước video" />
            </div>
            {script ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button type="button" className="btn-ghost !py-2" disabled={busy === "render"} onClick={() => (playing ? stop() : play())}>
                  {playing ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />} {playing ? "Dừng" : "Xem trước"}
                </button>
                <button type="button" className="btn-primary !py-2" disabled={busy !== null} onClick={render}>
                  {busy === "render" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Video size={15} aria-hidden />} {busy === "render" ? `Đang dựng… ${Math.round(progress * 100)}%` : "Tạo file video"}
                </button>
                {out && (
                  <a className="btn-outline !py-2" href={out.url} download={`video-${(listing?.sku ?? "san-pham").toLowerCase()}.${out.ext}`}>
                    <Download size={15} aria-hidden /> Tải video (.{out.ext})
                  </a>
                )}
              </div>
            ) : (
              <p className="text-center text-sm text-ink-mute">Viết kịch bản để xem trước video ở đây.</p>
            )}
            {busy === "render" && <p className="text-sm text-ink-mute">Giữ tab này mở trong lúc dựng (khoảng {total} giây).</p>}
          </div>
        </div>
      </section>

      {script && res && (
        <section className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">
              Kịch bản {res.mode === "ai" ? "do AI viết" : "tự động"} · {script.scenes.length} cảnh · {Math.round(total)} giây
            </h3>
            <select className="input !w-auto !py-1.5 text-sm" aria-label="Bảng màu" value={script.palette} onChange={(e) => setScript({ ...script, palette: e.target.value })}>
              {Object.entries(PAL).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {res.issues.length > 0 && (
            <div className={`rounded-xl border p-3 text-base ${TONE.warn}`}>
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
          <ol className="grid gap-3 md:grid-cols-2">
            {script.scenes.map((s, i) => (
              <li key={i} className="rounded-2xl border border-line p-3">
                <p className="mb-2 flex items-center justify-between text-sm text-ink-mute">
                  <b className="text-ink">
                    Cảnh {i + 1} · {KIND_LABEL[s.kind]}
                  </b>
                  <span className="flex items-center gap-1">
                    <input aria-label={`Số giây cảnh ${i + 1}`} className="input !w-16 !px-2 !py-1 text-right text-sm" inputMode="decimal" value={s.seconds} onChange={(e) => setScene(i, { seconds: Math.min(8, Math.max(1, Number(e.target.value.replace(",", ".")) || 1)) })} /> giây
                  </span>
                </p>
                <input aria-label={`Chữ lớn cảnh ${i + 1}`} className="input mb-2 !py-1.5 font-semibold" maxLength={42} value={s.headline} onChange={(e) => setScene(i, { headline: e.target.value })} />
                <input aria-label={`Chữ nhỏ cảnh ${i + 1}`} className="input !py-1.5 text-base" maxLength={80} value={s.sub} onChange={(e) => setScene(i, { sub: e.target.value })} placeholder="(không có)" />
              </li>
            ))}
          </ol>
          {(script.caption || script.hashtags.length > 0) && (
            <div className="rounded-2xl bg-cream p-3 text-base">
              <div className="mb-1 flex items-center justify-between">
                <b>Caption đăng kèm</b>
                <button
                  type="button"
                  className="text-sm font-semibold text-brand"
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
      )}
    </div>
  );
}
