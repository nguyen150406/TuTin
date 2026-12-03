// Bộ dựng video quảng cáo AI chạy trên trình duyệt:
//  1. hình: mỗi cảnh một ảnh – ảnh cảnh AI dựng từ ảnh sản phẩm thật (máy chủ gọi Gemini) hoặc chính ảnh thật;
//  2. tiếng: lời đọc từng cảnh (Gemini TTS) + nhạc nền tự soạn bằng WebAudio theo không khí kịch bản, nhạc tự hạ khi có lời;
//  3. dựng: canvas vẽ từng khung (máy quay Ken Burns, chuyển cảnh, chữ động, phụ đề, hạt sáng), MediaRecorder ghi hình + tiếng.
// Không cần máy chủ dựng video; file tải về là MP4 (Chrome/Edge mới) hoặc WebM.

export type Scene = {
  kind: "mo_dau" | "diem_noi_bat" | "gia" | "keu_goi";
  headline: string;
  sub: string;
  seconds: number;
  motion: "zoom_in" | "zoom_out" | "pan_left" | "pan_right";
  voice?: string;
  transition?: "mo_dan" | "truot" | "phong_to" | "lat" | "cat";
  effect?: "bat_len" | "truot_len" | "go_chu";
  shot?: "toan_canh" | "can_canh" | "boi_canh" | "dong_goi";
  image_prompt?: string;
};
export type Script = { title: string; palette: string; scenes: Scene[]; caption: string; hashtags: string[]; note?: string; music?: string; voice_style?: string };

export const PAL: Record<string, { name: string; bg1: string; bg2: string; accent: string; ink: string }> = {
  xanh_tin_cay: { name: "Xanh tin cậy", bg1: "#123a6b", bg2: "#0b74c4", accent: "#60c1e5", ink: "#0b2545" },
  cam_nang_dong: { name: "Cam năng động", bg1: "#9a3412", bg2: "#f97316", accent: "#fde047", ink: "#431407" },
  den_sang_trong: { name: "Đen sang trọng", bg1: "#0b0b0f", bg2: "#2b2b33", accent: "#d4af37", ink: "#0b0b0f" },
  hong_tuoi: { name: "Hồng tươi", bg1: "#9d174d", bg2: "#f472b6", accent: "#fff1f2", ink: "#831843" },
  xanh_la_tu_nhien: { name: "Xanh lá tự nhiên", bg1: "#14532d", bg2: "#16a34a", accent: "#bbf7d0", ink: "#052e16" },
};
export const MUSIC_LABEL: Record<string, string> = { vui_tuoi: "Vui tươi", soi_dong: "Sôi động", sang_trong: "Sang trọng", am_ap: "Ấm áp", nhe_nhang: "Nhẹ nhàng" };
export const VOICE_LABEL: Record<string, string> = { nu_tre: "Nữ trẻ", nu_am: "Nữ ấm", nam_tram: "Nam trầm", nam_tre: "Nam trẻ" };
export const SHOT_LABEL: Record<string, string> = { toan_canh: "Toàn cảnh", can_canh: "Cận cảnh", boi_canh: "Bối cảnh", dong_goi: "Đóng gói" };

// ---------------------------------------------------------------- tiện ích vẽ
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x: number) => {
  const v = clamp(x);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
const backOut = (x: number) => {
  const v = clamp(x);
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(v - 1, 3) + c1 * Math.pow(v - 1, 2);
};

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 3): string[] {
  const words = text.split(/\s+/).filter(Boolean);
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
  return lines.slice(0, maxLines);
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function timeline(s: Script) {
  const starts: number[] = [];
  let acc = 0;
  for (const sc of s.scenes) {
    starts.push(acc);
    acc += sc.seconds;
  }
  return { starts, total: acc };
}

export type FrameOpts = {
  /** Ảnh riêng từng cảnh (ảnh cảnh AI hoặc ảnh thật). Không có → xoay vòng `imgs`. */
  sceneImgs?: (HTMLImageElement | null)[];
  /** Cảnh nào dùng ảnh tràn khung (ảnh cảnh AI) thay vì thẻ ảnh. */
  full?: boolean[];
  captions?: boolean;
  /** Thời lượng lời đọc từng cảnh (giây) để phụ đề chạy khớp tiếng. */
  voiceDur?: number[];
};

const buffers = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
function offscreen(W: number, H: number) {
  const k = `${W}x${H}`;
  let b = buffers.get(k);
  if (!b) {
    const mk = () => {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      return c;
    };
    b = [mk(), mk()];
    buffers.set(k, b);
  }
  return b;
}

/** Vẽ một khung hình tại thời điểm t (giây). */
export function drawFrame(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, s: Script, imgs: HTMLImageElement[], font: string, shop: string, opts: FrameOpts = {}) {
  if (!s.scenes.length) return;
  const { starts, total } = timeline(s);
  const tt = clamp(t, 0, total - 0.0001);
  let idx = 0;
  for (let i = 0; i < starts.length; i++) if (tt >= starts[i]) idx = i;
  const sc = s.scenes[idx];
  const since = tt - starts[idx];
  const local = clamp(since / sc.seconds);
  const imgOf = (i: number) => opts.sceneImgs?.[i] ?? (imgs.length ? imgs[i % imgs.length] : null);
  const fullOf = (i: number) => Boolean(opts.full?.[i] && imgOf(i));
  const TR = Math.min(0.55, sc.seconds * 0.25);
  const tr = sc.transition ?? "mo_dan";
  if (idx > 0 && since < TR && tr !== "cat") {
    const [a, b] = offscreen(W, H);
    const ac = a.getContext("2d")!;
    const bc = b.getContext("2d")!;
    drawScene(ac, W, H, s, idx - 1, 1, tt, imgOf(idx - 1), fullOf(idx - 1), font, shop);
    drawScene(bc, W, H, s, idx, local, tt, imgOf(idx), fullOf(idx), font, shop);
    const e = easeInOut(since / TR);
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    if (tr === "truot") {
      ctx.drawImage(a, -W * e, 0);
      ctx.drawImage(b, W * (1 - e), 0);
    } else if (tr === "phong_to") {
      const z = (cv: HTMLCanvasElement, k: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.drawImage(cv, (W - W * k) / 2, (H - H * k) / 2, W * k, H * k);
      };
      z(a, 1 + 0.2 * e, 1);
      z(b, 1.2 - 0.2 * e, e);
    } else if (tr === "lat") {
      ctx.drawImage(a, 0, 0);
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.42, e * Math.hypot(W, H) * 0.62, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(b, 0, 0);
    } else {
      ctx.drawImage(a, 0, 0);
      ctx.globalAlpha = e;
      ctx.drawImage(b, 0, 0);
    }
    ctx.restore();
  } else {
    drawScene(ctx, W, H, s, idx, local, tt, imgOf(idx), fullOf(idx), font, shop);
    if (idx > 0 && tr === "cat" && since < 0.14) {
      ctx.fillStyle = `rgba(255,255,255,${(1 - since / 0.14) * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (opts.captions && sc.voice) drawCaption(ctx, W, H, sc, since, opts.voiceDur?.[idx], font);
  // thanh tiến trình theo cảnh
  const gap = W * 0.012;
  const segW = (W * 0.9 - gap * (s.scenes.length - 1)) / s.scenes.length;
  s.scenes.forEach((_, i) => {
    const x = W * 0.05 + i * (segW + gap);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    rr(ctx, x, H - W * 0.04, segW, W * 0.008, W * 0.004);
    ctx.fill();
    const fill = i < idx ? 1 : i === idx ? local : 0;
    if (fill) {
      ctx.fillStyle = "#ffffff";
      rr(ctx, x, H - W * 0.04, segW * fill, W * 0.008, W * 0.004);
      ctx.fill();
    }
  });
  // mở đầu / kết thúc mờ dần
  const fade = tt < 0.35 ? 1 - tt / 0.35 : total - tt < 0.45 ? 1 - (total - tt) / 0.45 : 0;
  if (fade > 0) {
    ctx.fillStyle = `rgba(0,0,0,${fade})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawScene(ctx: CanvasRenderingContext2D, W: number, H: number, s: Script, i: number, local: number, T: number, img: HTMLImageElement | null, full: boolean, font: string, shop: string) {
  const sc = s.scenes[i];
  const pal = PAL[s.palette] ?? PAL.xanh_tin_cay;
  const tall = H > W;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, pal.bg1);
  g.addColorStop(1, pal.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  let textTop: number;
  const ok = Boolean(img && img.width);
  if (ok && full) {
    // Ảnh cảnh AI: tràn khung, máy quay Ken Burns rõ (phóng / lùi / lia) + lớp tối dưới cho chữ.
    const im = img!;
    const cover = Math.max(W / im.width, H / im.height);
    const z = sc.motion === "zoom_in" ? 1.04 + 0.14 * ease(local) : sc.motion === "zoom_out" ? 1.18 - 0.14 * ease(local) : 1.14;
    const k = cover * z;
    const w = im.width * k;
    const h = im.height * k;
    const px = sc.motion === "pan_left" ? 0.5 - local : sc.motion === "pan_right" ? local - 0.5 : 0;
    ctx.drawImage(im, (W - w) / 2 + px * (w - W) * 0.9, (H - h) / 2 - (h - H) * 0.15 * easeInOut(local), w, h);
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.2);
    top.addColorStop(0, "rgba(0,0,0,0.35)");
    top.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, H * 0.2);
    const bot = ctx.createLinearGradient(0, H * (tall ? 0.48 : 0.4), 0, H);
    bot.addColorStop(0, "rgba(0,0,0,0)");
    bot.addColorStop(0.45, "rgba(0,0,0,0.5)");
    bot.addColorStop(1, pal.bg1 + "f2");
    ctx.fillStyle = bot;
    ctx.fillRect(0, 0, W, H);
    textTop = H * (tall ? 0.66 : 0.6);
  } else {
    // Ảnh thật của shop (thường nền trắng, có thể có chữ sẵn): không cắt tràn – đặt nguyên ảnh trong thẻ bo góc,
    // nền là chính ảnh phóng to làm mờ; máy quay nhẹ trong thẻ + vệt sáng quét qua.
    const band = { top: W * (tall ? 0.16 : 0.14), bottom: H * (tall ? 0.62 : 0.58) };
    const box = { w: W * (tall ? 0.84 : 0.78), h: band.bottom - band.top };
    if (ok && "filter" in ctx) {
      const im = img!;
      const kb = Math.max(W / im.width, H / im.height) * (1.15 + 0.06 * local);
      ctx.save();
      ctx.filter = `blur(${Math.round(W * 0.05)}px) saturate(1.25)`;
      ctx.globalAlpha = 0.5;
      ctx.drawImage(im, (W - im.width * kb) / 2, (H - im.height * kb) / 2, im.width * kb, im.height * kb);
      ctx.restore();
    }
    const ov = ctx.createLinearGradient(0, band.top, 0, H);
    ov.addColorStop(0, pal.bg1 + "33");
    ov.addColorStop(0.55, pal.bg1 + "d9");
    ov.addColorStop(1, pal.bg1);
    ctx.fillStyle = ov;
    ctx.fillRect(0, 0, W, H);
    if (ok) {
      const im = img!;
      const zoom = sc.motion === "zoom_in" ? 0.93 + 0.07 * ease(local) : sc.motion === "zoom_out" ? 1 - 0.07 * ease(local) : 0.97;
      const panX = sc.motion === "pan_left" ? (0.5 - local) * 0.06 * W : sc.motion === "pan_right" ? (local - 0.5) * 0.06 * W : 0;
      const k = Math.min(box.w / im.width, box.h / im.height) * zoom;
      const w = im.width * k;
      const h = im.height * k;
      const x = (W - w) / 2 + panX;
      const y = band.top + (box.h - h) / 2 - W * 0.01 * Math.sin(T * 1.3);
      const r = W * 0.04;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = W * 0.06;
      ctx.shadowOffsetY = W * 0.02;
      ctx.fillStyle = "#ffffff";
      rr(ctx, x, y, w, h, r);
      ctx.fill();
      ctx.restore();
      ctx.save();
      rr(ctx, x, y, w, h, r);
      ctx.clip();
      ctx.drawImage(im, x, y, w, h);
      const sw = clamp((local - 0.12) / 0.5);
      if (sw > 0 && sw < 1) {
        const cx = x - w * 0.6 + sw * w * 2.2;
        const sh = ctx.createLinearGradient(cx - w * 0.25, y, cx + w * 0.25, y + h);
        sh.addColorStop(0, "rgba(255,255,255,0)");
        sh.addColorStop(0.5, "rgba(255,255,255,0.38)");
        sh.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sh;
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
    }
    textTop = band.bottom + W * 0.06;
  }
  particles(ctx, W, H, T, pal.accent);
  // nhãn shop
  ctx.font = `700 ${Math.round(W * 0.032)}px ${font}`;
  ctx.textBaseline = "middle";
  const tag = shop.slice(0, 32);
  const tw = ctx.measureText(tag).width + W * 0.06;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  rr(ctx, W * 0.05, W * 0.05, tw, W * 0.065, W * 0.032);
  ctx.fill();
  ctx.fillStyle = pal.ink;
  ctx.fillText(tag, W * 0.08, W * 0.05 + W * 0.0325);
  drawText(ctx, W, H, sc, local, font, pal, textTop, T);
  // viền tối nhẹ
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function particles(ctx: CanvasRenderingContext2D, W: number, H: number, T: number, color: string) {
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const r = W * (0.006 + hash(i) * 0.016);
    const speed = 0.25 + hash(i + 40) * 0.6;
    const y = (((hash(i + 80) * H - T * speed * H * 0.05) % H) + H) % H;
    const x = hash(i + 120) * W + Math.sin(T * 0.8 + i) * W * 0.02;
    ctx.globalAlpha = 0.12 + 0.18 * (0.5 + 0.5 * Math.sin(T * 2 + i * 1.7));
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Số tiền trong chữ (vd "Chỉ 119.000đ") chạy từ 0 lên trong nửa đầu cảnh giá. */
function countUp(text: string, p: number) {
  const m = text.match(/\d[\d.,]*/);
  if (!m || p >= 1) return text;
  const v = Number(m[0].replace(/[.,]/g, ""));
  if (!Number.isFinite(v) || v < 1000) return text;
  const cur = Math.round((v * ease(p)) / 1000) * 1000;
  return text.replace(m[0], cur.toLocaleString("vi-VN"));
}

function drawText(ctx: CanvasRenderingContext2D, W: number, H: number, sc: Scene, local: number, font: string, pal: (typeof PAL)[string], top: number, T: number) {
  const tSec = local * sc.seconds;
  const tall = H > W;
  const big = Math.round(W * (sc.kind === "gia" ? 0.095 : 0.078));
  ctx.font = `800 ${big}px ${font}`;
  ctx.textBaseline = "alphabetic";
  const headline = sc.kind === "gia" ? countUp(sc.headline, tSec / Math.min(1.4, sc.seconds * 0.5)) : sc.headline;
  const lines = wrap(ctx, headline, W * 0.86, tall ? 3 : 2);
  const finalLines = wrap(ctx, sc.headline, W * 0.86, tall ? 3 : 2);
  const lh = big * 1.15;
  let y = top + big;
  const badge = sc.kind === "gia" || sc.kind === "keu_goi";
  if (badge) {
    const bw = Math.max(...finalLines.map((l) => ctx.measureText(l).width)) + W * 0.1;
    const bh = finalLines.length * lh + big * 0.55;
    const pop = backOut(tSec / 0.45);
    const bx = W / 2;
    const by = y - big * 1.05 + bh / 2;
    if (sc.kind === "gia") {
      // hình ngôi sao xoay sau giá
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(T * 0.6);
      ctx.globalAlpha = 0.22 * clamp(tSec / 0.4);
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      const R = bw * 0.62;
      for (let k = 0; k < 24; k++) {
        const rad = k % 2 ? R * 0.78 : R;
        const a = (k / 24) * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(pop, pop);
    ctx.fillStyle = pal.accent;
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = W * 0.03;
    rr(ctx, -bw / 2, -bh / 2, bw, bh, big * 0.45);
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = badge ? pal.ink : "#ffffff";
  if (!badge) {
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = W * 0.02;
  }
  const effect = sc.effect ?? "truot_len";
  if (effect === "go_chu") {
    const totalChars = lines.join(" ").length;
    const shown = Math.floor(totalChars * clamp(tSec / (0.03 * totalChars + 0.15)));
    let left = shown;
    for (const l of lines) {
      const part = l.slice(0, Math.max(0, left));
      left -= l.length + 1;
      ctx.fillText(part, W / 2, y);
      if (shown < totalChars && left < 0 && part.length < l.length && Math.floor(T * 3) % 2 === 0) {
        const wPart = ctx.measureText(part).width;
        ctx.fillText("▌", W / 2 + wPart / 2 + big * 0.25, y);
      }
      y += lh;
    }
  } else if (effect === "bat_len") {
    let wi = 0;
    for (const l of lines) {
      const words = l.split(" ");
      const space = ctx.measureText(" ").width;
      const widths = words.map((w) => ctx.measureText(w).width);
      let x = W / 2 - (widths.reduce((a, b) => a + b, 0) + space * (words.length - 1)) / 2;
      ctx.textAlign = "left";
      words.forEach((w, k) => {
        const p = (tSec - 0.05 - wi * 0.07) / 0.28;
        if (p > 0) {
          const sc2 = backOut(p);
          ctx.save();
          ctx.globalAlpha = clamp(p * 2);
          ctx.translate(x + widths[k] / 2, y - big * 0.35);
          ctx.scale(sc2, sc2);
          ctx.fillText(w, -widths[k] / 2, big * 0.35);
          ctx.restore();
        }
        x += widths[k] + space;
        wi++;
      });
      ctx.textAlign = "center";
      y += lh;
    }
  } else {
    lines.forEach((l, li) => {
      const p = ease((tSec - 0.06 - li * 0.12) / 0.45);
      ctx.save();
      ctx.globalAlpha = p;
      ctx.fillText(l, W / 2, y + (1 - p) * big * 0.8);
      ctx.restore();
      y += lh;
    });
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";
  if (sc.sub) {
    const small = Math.round(W * 0.042);
    ctx.font = `500 ${small}px ${font}`;
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    ctx.globalAlpha = clamp((tSec - 0.45) / 0.35);
    let y2 = y + small * (badge ? 1.1 : 0.4);
    for (const l of wrap(ctx, sc.sub, W * 0.84, 2)) {
      ctx.fillText(l, W / 2, y2);
      y2 += small * 1.3;
    }
    y = y2;
    ctx.globalAlpha = 1;
  }
  if (sc.kind === "keu_goi") {
    const s2 = Math.round(W * 0.045);
    ctx.font = `800 ${s2}px ${font}`;
    const label = "Mua ngay  ›";
    const bw = ctx.measureText(label).width + W * 0.12;
    const bh = s2 * 2;
    const pulse = 1 + 0.045 * Math.sin(T * 6.5) * clamp((tSec - 0.6) / 0.3);
    const by = Math.min(y + s2 * 0.6, H - W * 0.24);
    ctx.save();
    ctx.globalAlpha = clamp((tSec - 0.55) / 0.3);
    ctx.translate(W / 2, by + bh / 2);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = "#ffffff";
    rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = pal.bg1;
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 2);
    ctx.restore();
  }
  ctx.textAlign = "left";
}

function drawCaption(ctx: CanvasRenderingContext2D, W: number, H: number, sc: Scene, since: number, dur: number | undefined, font: string) {
  const text = sc.voice ?? "";
  if (!text) return;
  const fs = Math.round(W * 0.034);
  ctx.save();
  ctx.font = `600 ${fs}px ${font}`;
  const maxW = W * 0.8;
  const words = text.split(/\s+/).filter(Boolean);
  const chunks: string[][] = [];
  let cur: string[] = [];
  for (const w of words) {
    const next = [...cur, w].join(" ");
    if (cur.length && ctx.measureText(next).width > maxW) {
      chunks.push(cur);
      cur = [w];
    } else cur.push(w);
  }
  if (cur.length) chunks.push(cur);
  const d = dur && dur > 0.3 ? dur : sc.seconds * 0.9;
  const p = clamp((since - 0.12) / d);
  const spoken = Math.floor(p * words.length);
  let acc = 0;
  let ci = chunks.length - 1;
  for (let k = 0; k < chunks.length; k++) {
    if (spoken < acc + chunks[k].length) {
      ci = k;
      break;
    }
    acc += chunks[k].length;
  }
  const chunk = chunks[ci];
  const line = chunk.join(" ");
  const tw = ctx.measureText(line).width;
  const bh = fs * 1.75;
  const by = H - W * 0.075 - bh;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  rr(ctx, (W - tw) / 2 - fs * 0.7, by, tw + fs * 1.4, bh, fs * 0.5);
  ctx.fill();
  let x = (W - tw) / 2;
  const space = ctx.measureText(" ").width;
  ctx.textBaseline = "middle";
  chunk.forEach((w, k) => {
    ctx.fillStyle = acc + k < spoken ? "#fde047" : "#ffffff";
    ctx.fillText(w, x, by + bh / 2 + 1);
    x += ctx.measureText(w).width + space;
  });
  ctx.restore();
}

// ---------------------------------------------------------------- ảnh, định dạng ghi
export const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Không đọc được ảnh"));
    i.src = src;
  });

/** Định dạng ghi trình duyệt hỗ trợ; có tiếng thì ưu tiên MP4 (H.264 + AAC). */
export const pickMime = (audio = false) =>
  (audio ? ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"] : ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"]).find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";

// ---------------------------------------------------------------- nhạc nền tự soạn (WebAudio, không cần file nhạc)
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
type Mood = { bpm: number; prog: number[][]; drums: "pop" | "edm" | "soft" | "none"; wave: OscillatorType; arp: boolean };
const MOODS: Record<string, Mood> = {
  vui_tuoi: { bpm: 112, prog: [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]], drums: "pop", wave: "triangle", arp: true },
  soi_dong: { bpm: 124, prog: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], drums: "edm", wave: "sawtooth", arp: true },
  sang_trong: { bpm: 82, prog: [[62, 65, 69, 72], [67, 71, 74, 77], [60, 64, 67, 71], [57, 60, 64, 67]], drums: "soft", wave: "sine", arp: true },
  am_ap: { bpm: 92, prog: [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [67, 71, 74, 77]], drums: "soft", wave: "triangle", arp: true },
  nhe_nhang: { bpm: 74, prog: [[60, 64, 67], [65, 69, 72], [57, 60, 64], [67, 71, 74]], drums: "none", wave: "sine", arp: false },
};

export async function synthMusic(mood: string | undefined, seconds: number): Promise<AudioBuffer> {
  const m = MOODS[mood ?? ""] ?? MOODS.am_ap;
  const sr = 44_100;
  const oc = new OfflineAudioContext(2, Math.ceil((seconds + 0.2) * sr), sr);
  const comp = oc.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 3;
  const master = oc.createGain();
  master.gain.setValueAtTime(0, 0);
  master.gain.linearRampToValueAtTime(0.9, 0.7);
  master.gain.setValueAtTime(0.9, Math.max(0.8, seconds - 1.6));
  master.gain.linearRampToValueAtTime(0, seconds);
  master.connect(comp).connect(oc.destination);
  const noise = oc.createBuffer(1, sr, sr);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const beat = 60 / m.bpm;
  const bar = beat * 4;
  const env = (g: GainNode, t: number, peak: number, a: number, d: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  };
  const tone = (type: OscillatorType, f: number, t: number, peak: number, a: number, d: number, lp = 2400, detune = 0) => {
    const o = oc.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    const flt = oc.createBiquadFilter();
    flt.type = "lowpass";
    flt.frequency.value = lp;
    const g = oc.createGain();
    env(g, t, peak, a, d);
    o.connect(flt).connect(g).connect(master);
    o.start(t);
    o.stop(t + a + d + 0.05);
  };
  const hit = (t: number, kind: "kick" | "hat" | "clap", peak: number) => {
    if (kind === "kick") {
      const o = oc.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      const g = oc.createGain();
      env(g, t, peak, 0.003, 0.26);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.3);
      return;
    }
    const src = oc.createBufferSource();
    src.buffer = noise;
    const flt = oc.createBiquadFilter();
    flt.type = kind === "hat" ? "highpass" : "bandpass";
    flt.frequency.value = kind === "hat" ? 7500 : 1700;
    const g = oc.createGain();
    env(g, t, peak, 0.002, kind === "hat" ? 0.05 : 0.14);
    src.connect(flt).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.2);
  };
  for (let b = 0; b * bar < seconds; b++) {
    const chord = m.prog[b % m.prog.length];
    const t0 = b * bar;
    // nền hòa âm (pad)
    for (const n of chord) for (const dt of [-7, 7]) tone(m.wave === "sawtooth" ? "sawtooth" : "triangle", midi(n), t0, m.wave === "sawtooth" ? 0.018 : 0.03, 0.35, bar + 0.2, m.wave === "sawtooth" ? 1100 : 1800, dt);
    // bass
    for (const k of m.drums === "edm" ? [0, 1, 2, 3] : [0, 2]) tone("sine", midi(chord[0] - 24), t0 + k * beat, 0.22, 0.01, beat * 0.9, 600);
    // rải hợp âm
    if (m.arp) for (let k = 0; k < 8; k++) tone(m.wave === "sine" ? "sine" : "triangle", midi(chord[k % chord.length] + 12 + (k >= 4 && m.wave !== "sine" ? 12 : 0)), t0 + (k * beat) / 2, m.wave === "sine" ? 0.07 : 0.05, 0.005, 0.32, 3200);
    // trống
    for (let k = 0; k < 4; k++) {
      const t = t0 + k * beat;
      if (m.drums === "pop") {
        if (k % 2 === 0) hit(t, "kick", 0.8);
        else hit(t, "clap", 0.22);
        hit(t + beat / 2, "hat", 0.1);
      } else if (m.drums === "edm") {
        hit(t, "kick", 0.85);
        if (k % 2) hit(t, "clap", 0.28);
        hit(t + beat / 2, "hat", 0.13);
      } else if (m.drums === "soft") {
        if (k === 0) hit(t, "kick", 0.45);
        if (k % 2) hit(t, "hat", 0.06);
      }
    }
  }
  return oc.startRendering();
}

/** Ghép nhạc nền + lời đọc: nhạc tự hạ khi có người đọc (ducking). */
export async function mixAudio(total: number, music: AudioBuffer | null, voices: { buf: AudioBuffer; at: number }[]): Promise<AudioBuffer> {
  const sr = 44_100;
  const oc = new OfflineAudioContext(2, Math.ceil((total + 0.1) * sr), sr);
  const out = oc.createDynamicsCompressor();
  out.threshold.value = -10;
  out.ratio.value = 4;
  out.connect(oc.destination);
  if (music) {
    const src = oc.createBufferSource();
    src.buffer = music;
    const g = oc.createGain();
    const base = voices.length ? 0.5 : 0.75;
    g.gain.setValueAtTime(base, 0);
    for (const v of [...voices].sort((a, b) => a.at - b.at)) {
      g.gain.setTargetAtTime(0.16, Math.max(0, v.at - 0.15), 0.06);
      g.gain.setTargetAtTime(base, v.at + v.buf.duration, 0.3);
    }
    src.connect(g).connect(out);
    src.start(0);
  }
  for (const v of voices) {
    const src = oc.createBufferSource();
    src.buffer = v.buf;
    const g = oc.createGain();
    g.gain.value = 1.15;
    src.connect(g).connect(out);
    src.start(v.at);
  }
  return loudnessUp(await oc.startRendering());
}

/**
 * Nâng âm lượng bản ghép cho đủ nghe trên loa điện thoại / laptop: nhạc tự soạn (nhất là "Nhẹ nhàng", sóng sine)
 * chỉ khoảng -33 dB, gần như im. Kéo độ to trung bình lên ~-16 dB nhưng không để đỉnh vượt -1 dB (không rè). Chỉ tăng, không giảm.
 */
export function loudnessUp(buf: AudioBuffer, targetRmsDb = -16, ceilingDb = -1): AudioBuffer {
  let sum = 0;
  let peak = 0;
  let n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      sum += d[i] * d[i];
      if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
    }
    n += d.length;
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  if (!peak || !rms) return buf;
  const gain = Math.min(10 ** (targetRmsDb / 20) / rms, 10 ** (ceilingDb / 20) / peak);
  if (gain <= 1.01) return buf;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
  return buf;
}

// ---------------------------------------------------------------- chuẩn bị tài nguyên (gọi AI)
export type StepKey = "kich_ban" | "hinh_anh" | "giong_doc" | "nhac_nen" | "ghep";
export type StepState = "cho" | "dang" | "xong" | "bo_qua" | "loi";
export type PrepOpts = { aiImages: boolean; voice: boolean; music: boolean; voiceStyle: string; format: "9:16" | "1:1"; sku?: string | null; product: string };
export type Assets = { script: Script; sceneImgs: (HTMLImageElement | null)[]; full: boolean[]; voiceDur: number[]; audio: AudioBuffer | null; aiImages: number };

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}
async function post(path: string, body: unknown) {
  const res = await fetch(`/api/ban-hang${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new HttpError(d?.message || "Không kết nối được máy chủ.", res.status, d?.code);
  }
  return res;
}

// Lưu lại giữa các lần dựng (đổi chữ trên màn hình không phải tạo lại ảnh / giọng).
const imageCache = new Map<string, string>();
const voiceCache = new Map<string, AudioBuffer>();

async function decode(ab: ArrayBuffer) {
  return new OfflineAudioContext(1, 1, 44_100).decodeAudioData(ab);
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(n, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

const canRef = (p: string) => p.startsWith("data:image/") || p.startsWith("/ban-hang/demo/");

export async function prepareVideo(script: Script, photos: string[], o: PrepOpts, step: (k: StepKey, state: StepState, note?: string) => void): Promise<Assets> {
  const n = script.scenes.length;
  // 1. hình ảnh
  step("hinh_anh", "dang");
  const loaded = (await Promise.allSettled(photos.map(loadImg))).map((r) => (r.status === "fulfilled" ? r.value : null));
  const real = loaded.filter((x): x is HTMLImageElement => Boolean(x));
  const sceneImgs: (HTMLImageElement | null)[] = script.scenes.map((_, i) => (real.length ? real[i % real.length] : null));
  const full = script.scenes.map(() => false);
  let aiImages = 0;
  let imgNote = real.length ? `${real.length} ảnh thật của sản phẩm` : "Chưa có ảnh sản phẩm – nền màu + chữ";
  if (o.aiImages) {
    const ref = photos.find(canRef) ?? null;
    const want = script.scenes.map((s, i) => ({ s, i })).filter((x) => x.s.image_prompt).slice(0, 5);
    let blocked: string | null = null;
    await pool(want, 2, async ({ s, i }) => {
      if (blocked) return;
      const key = `${o.format}|${o.sku ?? ""}|${ref?.slice(-40) ?? ""}|${s.shot}|${s.image_prompt}`;
      try {
        let url = imageCache.get(key);
        if (!url) {
          const r = await post("/video/canh", { prompt: s.image_prompt, shot: s.shot ?? "boi_canh", format: o.format, product: o.product, ref, sku: ref ? null : (o.sku ?? null) });
          url = ((await r.json()) as { image: string }).image;
          imageCache.set(key, url);
        }
        sceneImgs[i] = await loadImg(url);
        full[i] = true;
        aiImages++;
      } catch (e) {
        const err = e as HttpError;
        blocked = err.status === 429 ? "Model tạo ảnh của Gemini cần khóa đã bật thanh toán – tạm dùng ảnh thật" : err.message;
      }
    });
    if (aiImages) imgNote = `AI dựng ${aiImages} ảnh cảnh từ ảnh sản phẩm thật${blocked ? ` (${blocked})` : ""}`;
    else if (blocked) imgNote = `${blocked}${real.length ? "" : "; chưa có ảnh sản phẩm"}`;
  }
  step("hinh_anh", aiImages || real.length ? "xong" : "bo_qua", imgNote);

  // 2. lồng tiếng
  const voiceBufs: (AudioBuffer | null)[] = Array(n).fill(null);
  if (o.voice) {
    step("giong_doc", "dang");
    let fail: string | null = null;
    let blocked = false; // hết hạn mức → thôi gửi các câu còn lại (gửi thêm chỉ nhận lỗi y hệt)
    const lines = script.scenes.map((s, i) => ({ text: (s.voice ?? "").trim(), i })).filter((x) => x.text);
    await pool(lines, 2, async ({ text, i }) => {
      const key = `${o.voiceStyle}|${text}`;
      if (blocked && !voiceCache.has(key)) return;
      try {
        let buf = voiceCache.get(key);
        if (!buf) {
          const r = await post("/video/giong-doc", { text, voice: o.voiceStyle });
          buf = await decode(await r.arrayBuffer());
          voiceCache.set(key, buf);
        }
        voiceBufs[i] = buf;
      } catch (e) {
        fail = (e as Error).message;
        if ((e as HttpError).status === 429) blocked = true;
      }
    });
    const ok = voiceBufs.filter(Boolean).length;
    const label = `giọng ${VOICE_LABEL[o.voiceStyle] ?? o.voiceStyle}`;
    if (!lines.length) step("giong_doc", "bo_qua", "Kịch bản chưa có lời đọc");
    else if (ok === lines.length) step("giong_doc", "xong", `${ok} câu · ${label}`);
    else step("giong_doc", "loi", ok ? `Chỉ đọc được ${ok}/${lines.length} câu (${label}). ${fail ?? ""}` : `Không lồng tiếng được (${label}). ${fail ?? ""}`);
  } else step("giong_doc", "bo_qua", "Đã tắt");

  // Cảnh nào lời đọc dài hơn thời lượng thì kéo dài cảnh cho đủ.
  const scenes = script.scenes.map((s, i) => {
    const d = voiceBufs[i]?.duration ?? 0;
    return d ? { ...s, seconds: Math.round(Math.max(s.seconds, d + 0.55) * 10) / 10 } : s;
  });
  const out: Script = { ...script, scenes };
  const { starts, total } = timeline(out);

  // 3. nhạc nền
  let music: AudioBuffer | null = null;
  if (o.music) {
    step("nhac_nen", "dang");
    try {
      music = await synthMusic(script.music, total);
      step("nhac_nen", "xong", `Nhạc ${MUSIC_LABEL[script.music ?? ""] ?? "ấm áp"} · ${Math.round(total)} giây, tự soạn theo kịch bản`);
    } catch {
      step("nhac_nen", "loi", "Trình duyệt không tạo được âm thanh");
    }
  } else step("nhac_nen", "bo_qua", "Đã tắt");

  // 4. ghép tiếng
  step("ghep", "dang");
  const voices = voiceBufs.map((buf, i) => (buf ? { buf, at: starts[i] + 0.15 } : null)).filter((x): x is { buf: AudioBuffer; at: number } => Boolean(x));
  const audio = music || voices.length ? await mixAudio(total, music, voices).catch(() => null) : null;
  step("ghep", "xong", audio ? "Ghép lời đọc + nhạc (nhạc tự hạ khi có lời)" : "Video không có tiếng");
  return { script: out, sceneImgs, full, voiceDur: voiceBufs.map((b) => b?.duration ?? 0), audio, aiImages };
}
