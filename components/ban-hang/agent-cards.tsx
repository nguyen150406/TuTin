"use client";

import { AlertTriangle, CheckCircle2, ClipboardCopy, Download, FileSpreadsheet, Loader2, Mail, Pause, Play, Undo2, Video, Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatCard } from "@/lib/ban-hang/api-types";
import { api } from "./api";
import { MomoPaymentCard } from "./momo-panel";
import { ChannelChip, TONE } from "./ui";
import { drawFrame, loadImg, pickMime, type Script } from "./video";

// Thẻ kết quả các việc agent đã làm trong khung Trợ lý AI: bản nháp niêm yết, thay đổi dữ liệu (có hoàn tác),
// video (tự dựng ngay trên trình duyệt), file tải về, thư khiếu nại. Giao diện theo TrustMart (card / btn-* / chip).

export type ActionCard = Extract<ChatCard, { type: "niem_yet" | "thay_doi" | "video" | "tai_file" | "khieu_nai" | "momo" }>;
export const isActionCard = (c: ChatCard): c is ActionCard => ["niem_yet", "thay_doi", "video", "tai_file", "khieu_nai", "momo"].includes(c.type);
const CH_NAME: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok Shop", lazada: "Lazada", tiki: "Tiki", khac: "Khác" };

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy: async (key: string, text: string) => {
      await navigator.clipboard.writeText(text).catch(() => {});
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    },
  };
}

export function ActionCardView({ c, fresh, shopName, onUndone, onChanged, goTab }: { c: ActionCard; fresh?: boolean; shopName: string; onUndone: () => void; onChanged: () => void; goTab: (tab: "listing") => void }) {
  if (c.type === "niem_yet") return <ListingCard c={c} goTab={goTab} />;
  if (c.type === "thay_doi") return <ChangeCard c={c} onUndone={onUndone} onChanged={onChanged} />;
  if (c.type === "video") return <VideoCard c={c} shopName={shopName} autoRender={fresh} />;
  if (c.type === "momo") return <MomoPaymentCard initial={c.data.payment} onPaid={onChanged} />;
  if (c.type === "tai_file")
    return (
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-trust-soft text-trust-dark">
          <FileSpreadsheet size={19} aria-hidden />
        </span>
        <div className="min-w-[200px] flex-1">
          <b>{c.title}</b>
          {c.data.note && <p className="text-xs text-ink-soft">{c.data.note}</p>}
        </div>
        <a className="btn-primary !py-2" href={c.data.url} download>
          <Download size={15} aria-hidden /> {c.data.label}
        </a>
      </div>
    );
  return <DisputeCard c={c} />;
}

// ---------------------------------------------------------------- niêm yết
function ListingCard({ c, goTab }: { c: Extract<ActionCard, { type: "niem_yet" }>; goTab: (tab: "listing") => void }) {
  const d = c.data.draft;
  const chs = Object.keys(d.channels);
  const [tab, setTab] = useState(chs[0] ?? "");
  const v = d.channels[tab as keyof typeof d.channels];
  const { copied, copy } = useCopy();
  return (
    <section className="card overflow-hidden text-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
        {c.data.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.data.image} alt="Ảnh sản phẩm" className="h-14 w-14 rounded-xl object-cover" />
        ) : (
          <span className="grid h-14 w-14 place-items-center rounded-xl bg-brand-soft text-brand">
            <Wand2 size={22} aria-hidden />
          </span>
        )}
        <div className="min-w-[180px] flex-1">
          <b>{c.title}</b>
          <p className="text-xs text-ink-soft">
            {[d.brand, d.category, `SKU gợi ý ${d.sku_suggestion}`].filter(Boolean).join(" · ")} · {c.data.mode === "ai" ? "AI soạn" : "mẫu tự động"}
          </p>
        </div>
        {c.data.saved ? (
          <span className={`chip border ${TONE.trust}`}>
            <CheckCircle2 size={13} aria-hidden /> Đã lưu · {c.data.saved.sku}
          </span>
        ) : (
          <span className={`chip border ${TONE.warn}`}>Chưa lưu – gõ “lưu đi” để lưu</span>
        )}
      </div>
      <div className="space-y-3 p-3">
        {d.highlights.length > 0 && (
          <ul className="list-disc space-y-0.5 pl-5 text-ink-soft">
            {d.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        )}
        {chs.length > 0 && (
          <div>
            <div className="mb-2 flex flex-wrap gap-1">
              {chs.map((ch) => (
                <button key={ch} type="button" aria-pressed={tab === ch} onClick={() => setTab(ch)} className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === ch ? "bg-brand text-white" : "bg-cream text-ink-soft"}`}>
                  {CH_NAME[ch] ?? ch}
                </button>
              ))}
            </div>
            {v && (
              <div className="rounded-2xl bg-cream p-3">
                <div className="flex items-start justify-between gap-2">
                  <b>{v.title}</b>
                  <button type="button" className="shrink-0 text-xs font-semibold text-brand" onClick={() => void copy(tab, `${v.title}\n\n${v.description.replace(/\*\*(.+?)\*\*/g, "$1")}${v.hashtags.length ? `\n\n${v.hashtags.join(" ")}` : ""}`)}>
                    <ClipboardCopy size={12} className="mr-1 inline" aria-hidden />
                    {copied === tab ? "Đã chép" : "Chép"}
                  </button>
                </div>
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-ink-mute">Xem mô tả</summary>
                  <div className="prose-chat prose-seller mt-2 text-xs leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{v.description}</ReactMarkdown>
                  </div>
                  {v.hashtags.length > 0 && <p className="mt-1 text-xs text-brand">{v.hashtags.join(" ")}</p>}
                </details>
              </div>
            )}
          </div>
        )}
        {(c.data.issues.length > 0 || d.needs_confirmation.length > 0) && (
          <div className={`rounded-xl border p-2.5 text-xs ${TONE.warn}`}>
            <b className="flex items-center gap-1">
              <AlertTriangle size={13} aria-hidden /> Nên xem lại
            </b>
            <ul className="mt-1 list-disc pl-5">
              {c.data.issues.map((i, k) => (
                <li key={`i${k}`}>
                  {i.terms.length ? `“${i.terms.join("”, “")}” – ` : ""}
                  {i.explanation}
                </li>
              ))}
              {d.needs_confirmation.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        )}
        <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => goTab("listing")}>
          <Wand2 size={13} aria-hidden /> Sửa chi tiết ở tab Đăng sản phẩm
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- thay đổi dữ liệu + hoàn tác
function ChangeCard({ c, onUndone, onChanged }: { c: Extract<ActionCard, { type: "thay_doi" }> & { undone?: boolean }; onUndone: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const undone = Boolean((c as { undone?: boolean }).undone);
  const undo = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const u of c.data.undo) await api(u.path, { method: u.method, body: u.body });
      onUndone();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`card overflow-hidden text-xs ${undone ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <b className="flex items-center gap-1.5 text-sm">
          <CheckCircle2 size={15} className="text-trust-dark" aria-hidden /> {c.title}
          {undone && <span className="font-normal text-ink-mute">· đã hoàn tác</span>}
        </b>
        {c.data.undo.length > 0 && !undone && (
          <button type="button" className="btn-ghost !py-1 text-xs" disabled={busy} onClick={undo}>
            {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Undo2 size={13} aria-hidden />} Hoàn tác
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-cream text-ink-mute">
            <tr>
              <th className="p-2">Mục</th>
              <th className="p-2">Trước</th>
              <th className="p-2">Sau</th>
            </tr>
          </thead>
          <tbody>
            {c.data.rows.map((r, i) => (
              <tr key={i} className="border-t border-line">
                <td className="p-2 font-semibold">{r.label}</td>
                <td className="p-2 text-ink-mute">{r.before}</td>
                <td className="p-2">{r.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(c.data.note || err) && <p className={`px-4 py-2 ${err ? "text-danger" : "text-ink-mute"}`}>{err ?? c.data.note}</p>}
    </section>
  );
}

// ---------------------------------------------------------------- video (dựng trên trình duyệt)
export function VideoPlayer({ script, photos, shopName, format, file, autoRender = false }: { script: Script; photos: string[]; shopName: string; format: "9:16" | "1:1"; file: string; autoRender?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const imgs = useRef<HTMLImageElement[]>([]);
  const raf = useRef<number | null>(null);
  const started = useRef(false);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<{ url: string; ext: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const W = format === "9:16" ? 720 : 900;
  const H = format === "9:16" ? 1280 : 900;
  const font = useMemo(() => (typeof window === "undefined" ? "sans-serif" : getComputedStyle(document.querySelector(".tm") ?? document.body).fontFamily || "sans-serif"), []);
  const total = script.scenes.reduce((s, x) => s + x.seconds, 0);
  const draw = (t: number) => {
    const c = canvas.current;
    if (c) drawFrame(c.getContext("2d")!, W, H, t, script, imgs.current, font, shopName);
  };
  useEffect(() => {
    let alive = true;
    Promise.all(photos.map((p) => loadImg(p).catch(() => null)))
      .then((x) => {
        if (!alive) return;
        imgs.current = x.filter((i): i is HTMLImageElement => Boolean(i));
        setReady(true);
      })
      .catch(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [photos]);
  useEffect(() => {
    if (ready) draw(0.8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, script, format]);
  useEffect(
    () => () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    },
    [],
  );
  useEffect(
    () => () => {
      if (out) URL.revokeObjectURL(out.url);
    },
    [out],
  );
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
    if (!c) return;
    const mime = pickMime();
    if (!mime || !c.captureStream) return setErr("Trình duyệt này chưa hỗ trợ ghi video. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.");
    setBusy(true);
    setErr(null);
    setOut(null);
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      setOut({ url: URL.createObjectURL(new Blob(chunks, { type: mime.split(";")[0] })), ext: mime.startsWith("video/mp4") ? "mp4" : "webm" });
      setBusy(false);
    };
    rec.start(250);
    play(() => setTimeout(() => rec.stop(), 150));
  };
  // Thẻ mới do agent vừa tạo → tự dựng luôn, người bán chỉ việc tải về.
  useEffect(() => {
    if (autoRender && ready && !started.current) {
      started.current = true;
      render();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRender, ready]);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className={`overflow-hidden rounded-2xl bg-cream shadow-card ${format === "9:16" ? "w-[220px]" : "w-[280px]"}`}>
        <canvas ref={canvas} width={W} height={H} className="block h-auto w-full" aria-label="Xem trước video" />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => (playing ? stop() : play())}>
          {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />} {playing ? "Dừng" : "Xem trước"}
        </button>
        {out ? (
          <a className="btn-primary !py-1.5 text-xs" href={out.url} download={`video-${file}.${out.ext}`}>
            <Download size={14} aria-hidden /> Tải video (.{out.ext})
          </a>
        ) : (
          <button type="button" className="btn-primary !py-1.5 text-xs" disabled={busy || !ready} onClick={render}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Video size={14} aria-hidden />} {busy ? `Đang dựng… ${Math.round(progress * 100)}%` : "Tạo file video"}
          </button>
        )}
      </div>
      {busy && <p className="text-xs text-ink-mute">Giữ tab này mở trong lúc dựng (khoảng {Math.round(total)} giây).</p>}
      {err && (
        <p className="text-xs text-danger" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

function VideoCard({ c, shopName, autoRender }: { c: Extract<ActionCard, { type: "video" }>; shopName: string; autoRender?: boolean }) {
  const { copied, copy } = useCopy();
  const s = c.data.script as unknown as Script;
  return (
    // Chia cột theo bề rộng của chính thẻ (container query), không theo cửa sổ: trong khung trợ lý hẹp ~400px
    // video nằm trên, kịch bản bên dưới; chỉ khi thẻ đủ rộng (≥ 36rem) mới đặt hai cột cạnh nhau.
    <section className="card @container p-4 text-sm">
      <div className="grid gap-4 @xl:grid-cols-[auto_minmax(0,1fr)]">
        <VideoPlayer script={s} photos={c.data.photos} shopName={shopName} format={c.data.format} file={c.data.file} autoRender={autoRender} />
        <div className="min-w-0 space-y-2">
          <b>{c.title}</b>
          <p className="text-xs text-ink-mute">{c.data.mode === "ai" ? "AI viết kịch bản" : "Kịch bản mẫu (AI không chạy)"} · {c.data.photos.length} ảnh · dựng ngay trên máy bạn</p>
          <ol className="list-decimal space-y-0.5 pl-5 text-xs text-ink-soft">
            {s.scenes.map((x, i) => (
              <li key={i}>
                <b className="text-ink">{x.headline}</b>
                {x.sub ? ` – ${x.sub}` : ""} <span className="text-ink-mute">({x.seconds}s)</span>
              </li>
            ))}
          </ol>
          {c.data.issues.length > 0 && (
            <p className={`rounded-xl border p-2 text-xs ${TONE.warn}`}>
              <AlertTriangle size={12} className="mr-1 inline" aria-hidden />
              Chữ trong video có từ dễ bị sàn phạt: {c.data.issues.map((i) => (i.terms.length ? i.terms.join(", ") : i.explanation)).join("; ")}
            </p>
          )}
          {(s.caption || s.hashtags.length > 0) && (
            <div className="rounded-2xl bg-cream p-2.5 text-xs">
              <div className="mb-1 flex items-center justify-between">
                <b>Caption đăng kèm</b>
                <button type="button" className="font-semibold text-brand" onClick={() => void copy("cap", `${s.caption}\n${s.hashtags.join(" ")}`)}>
                  <ClipboardCopy size={12} className="mr-1 inline" aria-hidden />
                  {copied === "cap" ? "Đã chép" : "Sao chép"}
                </button>
              </div>
              <p>{s.caption}</p>
              <p className="mt-1 text-brand">{s.hashtags.join(" ")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- thư khiếu nại
function DisputeCard({ c }: { c: Extract<ActionCard, { type: "khieu_nai" }> }) {
  const { copied, copy } = useCopy();
  return (
    <section className="card space-y-2 p-4 text-sm">
      <b className="flex items-center gap-1.5">
        <Mail size={15} className="text-brand" aria-hidden /> {c.title}
      </b>
      {c.data.disputes.map((d, i) => (
        <details key={i} className="rounded-2xl border border-line p-3" open={i === 0}>
          <summary className="flex cursor-pointer flex-wrap items-center gap-2">
            <ChannelChip channel={d.channel} name={CH_NAME[d.channel] ?? d.channel} />
            <span className="font-semibold">{d.subject}</span>
          </summary>
          <pre className="mt-2 font-sans text-xs whitespace-pre-wrap text-ink-soft">{d.body}</pre>
          <button type="button" className="btn-ghost mt-2 !py-1 text-xs" onClick={() => void copy(String(i), `${d.subject}\n\n${d.body}`)}>
            <ClipboardCopy size={12} aria-hidden /> {copied === String(i) ? "Đã chép" : "Chép thư"}
          </button>
        </details>
      ))}
    </section>
  );
}
