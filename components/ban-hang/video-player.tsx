"use client";

import { AlertTriangle, AudioLines, Captions, CheckCircle2, Circle, Download, Film, ImageIcon, Loader2, MinusCircle, Music2, Pause, Play, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { drawFrame, loadImg, pickMime, prepareVideo, timeline, VOICE_LABEL, type Assets, type Script, type StepKey, type StepState } from "./video-engine";

// Trình dựng video AI dùng chung (trang Video quảng cáo + thẻ video của trợ lý): hiện từng bước AI đang làm
// (phân cảnh → ảnh cảnh → lồng tiếng → nhạc → ghép), xem trước có tiếng, xuất MP4.

const STEPS: { key: StepKey; label: string; Icon: ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }> }[] = [
  { key: "kich_ban", label: "Phân cảnh & lời thoại", Icon: Wand2 },
  { key: "hinh_anh", label: "Ảnh từng cảnh", Icon: ImageIcon },
  { key: "giong_doc", label: "Lồng tiếng AI", Icon: AudioLines },
  { key: "nhac_nen", label: "Nhạc nền", Icon: Music2 },
  { key: "ghep", label: "Ghép tiếng & hình", Icon: Film },
];
type StepView = Record<StepKey, { state: StepState; note?: string }>;
const initSteps = (mode?: string): StepView => ({
  kich_ban: { state: "xong", note: mode === "ai" ? "AI viết kịch bản" : "Kịch bản mẫu (AI tạm không chạy)" },
  hinh_anh: { state: "cho" },
  giong_doc: { state: "cho" },
  nhac_nen: { state: "cho" },
  ghep: { state: "cho" },
});

export function AiVideoPlayer({
  script,
  photos,
  shopName,
  format,
  file,
  sku,
  product,
  mode,
  autoRender = false,
  compact = false,
}: {
  script: Script;
  photos: string[];
  shopName: string;
  format: "9:16" | "1:1";
  file: string;
  sku?: string | null;
  product: string;
  mode?: string;
  autoRender?: boolean;
  compact?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLImageElement[]>([]);
  const raf = useRef<number | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const started = useRef(false);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [steps, setSteps] = useState<StepView>(() => initSteps(mode));
  const [busy, setBusy] = useState<"prep" | "render" | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<{ url: string; ext: string; audio: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [opt, setOpt] = useState({ aiImages: true, voice: true, music: true, captions: true, voiceStyle: script.voice_style ?? "nu_tre" });
  const W = format === "9:16" ? 720 : 900;
  const H = format === "9:16" ? 1280 : 900;
  const font = useMemo(() => (typeof window === "undefined" ? "sans-serif" : getComputedStyle(document.querySelector(".tm") ?? document.body).fontFamily || "sans-serif"), []);
  const cur = assets?.script ?? script;
  const total = timeline(cur).total;

  const draw = (t: number) => {
    const c = canvas.current;
    if (!c) return;
    drawFrame(c.getContext("2d")!, W, H, t, cur, preview.current, font, shopName, assets ? { sceneImgs: assets.sceneImgs, full: assets.full, captions: opt.captions, voiceDur: assets.voiceDur } : { captions: false });
  };

  // Kịch bản / ảnh / tùy chọn đổi → phải dựng lại tài nguyên.
  const key = `${JSON.stringify(script)}|${photos.join("|")}|${format}|${opt.aiImages}|${opt.voice}|${opt.music}|${opt.voiceStyle}`;
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setAssets(null);
    setOut(null);
    setSteps(initSteps(mode));
  }
  useEffect(() => {
    let alive = true;
    Promise.allSettled(photos.map(loadImg)).then((r) => {
      if (!alive) return;
      preview.current = r.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
      draw(0.9);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos.join("|")]);
  useEffect(() => {
    draw(assets ? Math.min(1.2, total / 3) : 0.9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, script, format, opt.captions]);
  useEffect(
    () => () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      void audioCtx.current?.close().catch(() => {});
    },
    [],
  );
  useEffect(
    () => () => {
      if (out) URL.revokeObjectURL(out.url);
    },
    [out],
  );

  const prepare = async () => {
    setBusy("prep");
    setErr(null);
    setOut(null);
    setSteps(initSteps(mode));
    try {
      const a = await prepareVideo(script, photos, { aiImages: opt.aiImages, voice: opt.voice, music: opt.music, voiceStyle: opt.voiceStyle, format, sku, product }, (k, state, note) => setSteps((s) => ({ ...s, [k]: { state, note } })));
      setAssets(a);
      return a;
    } catch (e) {
      setErr((e as Error).message || "Không chuẩn bị được video.");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const stop = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    setPlaying(false);
  };

  /** Chạy video (kèm tiếng nếu có). dest: nơi ghi tiếng khi xuất file. Đồng hồ theo AudioContext để hình khớp tiếng. */
  const run = async (a: Assets, onEnd?: () => void, withDest?: (ctx: AudioContext, src: AudioBufferSourceNode) => void) => {
    stop();
    setPlaying(true);
    let clock = () => performance.now() / 1000;
    if (a.audio) {
      const ctx = new AudioContext();
      audioCtx.current = ctx;
      await ctx.resume().catch(() => {});
      const src = ctx.createBufferSource();
      src.buffer = a.audio;
      src.connect(ctx.destination);
      withDest?.(ctx, src);
      if (ctx.state === "running") {
        src.start();
        clock = () => ctx.currentTime;
      }
    }
    const t0 = clock();
    const len = timeline(a.script).total;
    const tick = () => {
      const t = clock() - t0;
      const c = canvas.current;
      if (c) drawFrame(c.getContext("2d")!, W, H, Math.min(t, len - 0.001), a.script, preview.current, font, shopName, { sceneImgs: a.sceneImgs, full: a.full, captions: opt.captions, voiceDur: a.voiceDur });
      setProgress(Math.min(1, t / len));
      if (t < len) raf.current = requestAnimationFrame(tick);
      else {
        raf.current = null;
        setPlaying(false);
        onEnd?.();
      }
    };
    raf.current = requestAnimationFrame(tick);
  };

  const play = async () => {
    const a = assets ?? (await prepare());
    if (a) await run(a);
  };

  const render = async () => {
    const c = canvas.current;
    if (!c) return;
    const a = assets ?? (await prepare());
    if (!a) return;
    const mime = pickMime(Boolean(a.audio));
    if (!mime || !c.captureStream) return setErr("Trình duyệt này chưa hỗ trợ ghi video. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.");
    setBusy("render");
    setErr(null);
    setOut(null);
    const video = c.captureStream(30);
    const tracks: MediaStreamTrack[] = [...video.getVideoTracks()];
    let rec: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    const start = () => {
      rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        setOut({ url: URL.createObjectURL(new Blob(chunks, { type: mime.split(";")[0] })), ext: mime.startsWith("video/mp4") ? "mp4" : "webm", audio: tracks.some((t) => t.kind === "audio") });
        setBusy(null);
      };
      rec.start(250);
    };
    await run(
      a,
      () => setTimeout(() => rec?.state === "recording" && rec.stop(), 200),
      (ctx, src) => {
        const dest = ctx.createMediaStreamDestination();
        src.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      },
    );
    start();
  };

  // Thẻ mới do trợ lý vừa tạo → tự chạy cả quy trình và xuất file.
  useEffect(() => {
    if (autoRender && !started.current) {
      started.current = true;
      void render();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRender]);

  const width = format === "9:16" ? (compact ? "w-[220px]" : "w-[270px]") : compact ? "w-[280px]" : "w-[340px]";
  const toggles: { k: "aiImages" | "voice" | "music" | "captions"; label: string; Icon: typeof Sparkles }[] = [
    { k: "aiImages", label: "Ảnh cảnh AI", Icon: Sparkles },
    { k: "voice", label: "Lồng tiếng", Icon: AudioLines },
    { k: "music", label: "Nhạc nền", Icon: Music2 },
    { k: "captions", label: "Phụ đề", Icon: Captions },
  ];
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className={`overflow-hidden rounded-2xl bg-cream shadow-card ${width}`}>
        <canvas ref={canvas} width={W} height={H} className="block h-auto w-full" aria-label="Xem trước video" />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy !== null} onClick={() => (playing ? stop() : void play())}>
          {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />} {playing ? "Dừng" : assets ? "Xem trước (có tiếng)" : "Dựng & xem trước"}
        </button>
        {out ? (
          <a className="btn-primary !py-1.5 text-xs" href={out.url} download={`video-${file}.${out.ext}`}>
            <Download size={14} aria-hidden /> Tải video (.{out.ext}{out.audio ? ", có tiếng" : ""})
          </a>
        ) : (
          <button type="button" className="btn-primary !py-1.5 text-xs" disabled={busy !== null || playing} onClick={() => void render()}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Film size={14} aria-hidden />} {busy === "prep" ? "AI đang chuẩn bị…" : busy === "render" ? `Đang xuất… ${Math.round(progress * 100)}%` : "Xuất file video"}
          </button>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {toggles.map(({ k, label, Icon }) => (
          <button key={k} type="button" aria-pressed={opt[k]} disabled={busy !== null} onClick={() => setOpt((o) => ({ ...o, [k]: !o[k] }))} className={`chip border text-[11px] transition ${opt[k] ? "border-brand/30 bg-brand-soft text-brand" : "border-line bg-white text-ink-mute line-through"}`}>
            <Icon size={12} aria-hidden /> {label}
          </button>
        ))}
        {opt.voice && (
          <select aria-label="Giọng đọc" className="input !h-auto !w-auto !rounded-full !px-2 !py-0.5 text-[11px]" disabled={busy !== null} value={opt.voiceStyle} onChange={(e) => setOpt((o) => ({ ...o, voiceStyle: e.target.value }))}>
            {Object.entries(VOICE_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                Giọng {l.toLowerCase()}
              </option>
            ))}
          </select>
        )}
      </div>
      <ol className="w-full max-w-sm space-y-1 rounded-2xl bg-cream/70 p-3 text-xs">
        {STEPS.map(({ key: k, label, Icon }) => {
          const st = steps[k];
          return (
            <li key={k} className="flex items-start gap-2">
              <span className="mt-px shrink-0">
                {st.state === "dang" ? <Loader2 size={14} className="animate-spin text-brand" aria-hidden /> : st.state === "xong" ? <CheckCircle2 size={14} className="text-trust-dark" aria-hidden /> : st.state === "loi" ? <AlertTriangle size={14} className="text-warn" aria-hidden /> : st.state === "bo_qua" ? <MinusCircle size={14} className="text-ink-mute" aria-hidden /> : <Circle size={14} className="text-ink-mute/60" aria-hidden />}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold">
                  <Icon size={12} className="text-ink-mute" aria-hidden /> {label}
                </span>
                {st.note && <span className="block text-ink-mute">{st.note}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {!busy && steps.giong_doc.state === "loi" && (
        <p className="flex max-w-sm items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-ink" role="status">
          <AlertTriangle size={14} className="mt-px shrink-0 text-warn" aria-hidden />
          <span>
            <b>Video {assets?.voiceDur.some(Boolean) ? "thiếu một phần lời đọc" : "chưa có lời đọc"}.</b> {steps.giong_doc.note}
          </span>
        </p>
      )}
      {busy && <p className="text-center text-xs text-ink-mute">Giữ tab này mở trong lúc dựng{busy === "render" ? ` (khoảng ${Math.round(total)} giây)` : ""}.</p>}
      {err && (
        <p className="text-xs text-danger" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
