import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "@/lib/env";
import { AiError, type AiProvider } from "./ai/gemini";
import { IMAGE_DATA_RE, isDemoImage } from "./catalog";

// Phần "AI" của video quảng cáo chạy ở máy chủ: lồng tiếng bằng Gemini TTS (trả WAV) và ảnh cảnh quảng cáo dựng từ
// ẢNH SẢN PHẨM THẬT làm mẫu (Gemini tạo ảnh: giữ nguyên dáng, men, hoa văn; đổi bối cảnh / ánh sáng / góc máy).
// Trình duyệt ghép các phần này thành video (canvas + WebAudio + MediaRecorder). Khóa chưa bật thanh toán → model ảnh
// trả 429: client dùng ảnh thật cho cảnh đó, video vẫn ra.

export const VOICES = { nu_tre: "Leda", nu_am: "Sulafat", nam_tram: "Charon", nam_tre: "Puck" } as const;
export type VoiceKey = keyof typeof VOICES;
const VOICE_STYLE: Record<VoiceKey, string> = {
  nu_tre: "giọng nữ trẻ, tươi vui, rõ ràng",
  nu_am: "giọng nữ ấm áp, nhẹ nhàng, tin cậy",
  nam_tram: "giọng nam trầm, chậm rãi, sang trọng",
  nam_tre: "giọng nam trẻ, năng động, hào hứng",
};

/** PCM 16-bit little-endian (Gemini TTS trả audio/L16) → file WAV. */
export function pcmToWav(pcm: Buffer, sampleRate = 24_000, channels = 1) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * channels * 2, 28);
  h.writeUInt16LE(channels * 2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const ttsModel = () => env().GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";
const imageModel = () => env().GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
const inline = (parts: { inlineData?: { mimeType: string; data: string } }[]) => parts.find((p) => p.inlineData?.data)?.inlineData;

/** Đọc một câu lời thoại tiếng Việt → WAV. */
export async function speak(ai: AiProvider, text: string, voice: VoiceKey = "nu_tre") {
  if (!ai.configured) throw new AiError("chua_cau_hinh", "Chưa cấu hình GEMINI_API_KEY nên chưa lồng tiếng được.");
  const res = await ai.generate({
    system: "",
    model: ttsModel(),
    contents: [{ role: "user", parts: [{ text: `Đọc lời quảng cáo sau bằng tiếng Việt, ${VOICE_STYLE[voice]}, tốc độ vừa phải, ngắt nghỉ tự nhiên:\n${text}` }] }],
    config: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[voice] } } } },
  });
  const a = inline(res.modelContent.parts);
  if (!a) throw new AiError("loi_khac", "Model giọng đọc không trả âm thanh.");
  const pcm = Buffer.from(a.data, "base64");
  if (/wav/i.test(a.mimeType)) return pcm;
  const rate = Number(a.mimeType.match(/rate=(\d+)/)?.[1]) || 24_000;
  return pcmToWav(pcm, rate);
}

const SHOT_TEXT: Record<string, string> = {
  toan_canh: "a hero shot of the whole product",
  can_canh: "an extreme close-up macro detail shot showing texture and craftsmanship",
  boi_canh: "a lifestyle scene showing the product in use in a beautiful real setting",
  dong_goi: "an elegant packshot with gift-ready presentation",
};

/** Ảnh mẫu (ảnh sản phẩm thật) đọc từ data URL hoặc ảnh có sẵn của shop mẫu trong public/. */
export async function refImage(src: string | null | undefined): Promise<{ mimeType: string; data: string } | null> {
  if (!src) return null;
  if (IMAGE_DATA_RE.test(src)) return { mimeType: src.slice(5, src.indexOf(";")), data: src.slice(src.indexOf(",") + 1) };
  if (isDemoImage(src)) {
    const buf = await readFile(join(process.cwd(), "public", ...src.split("/").filter(Boolean))).catch(() => null);
    if (!buf) return null;
    return { mimeType: src.endsWith(".png") ? "image/png" : src.endsWith(".webp") ? "image/webp" : "image/jpeg", data: buf.toString("base64") };
  }
  return null;
}

/** Ảnh một cảnh quảng cáo, dựng từ ảnh sản phẩm thật (nếu có) theo mô tả của kịch bản. Trả data URL. */
export async function sceneImage(ai: AiProvider, input: { prompt: string; shot: string; format: "9:16" | "1:1"; product: string; ref: { mimeType: string; data: string } | null }) {
  if (!ai.configured) throw new AiError("chua_cau_hinh", "Chưa cấu hình GEMINI_API_KEY.");
  const text = [
    input.ref
      ? "Use the attached photo as the exact product reference: keep the product's shape, proportions, glaze, colours, patterns and details identical. Do not redesign it."
      : `Product: ${input.product}.`,
    `Create ${SHOT_TEXT[input.shot] ?? SHOT_TEXT.toan_canh} for a short vertical social-media advertisement: ${input.prompt}.`,
    "Photorealistic commercial photography, cinematic soft lighting, rich but natural colours, shallow depth of field, premium look.",
    "No text, no letters, no logos, no watermark, no human faces. Leave calm space in the lower third for captions.",
  ].join(" ");
  const res = await ai.generate({
    system: "",
    model: imageModel(),
    contents: [{ role: "user", parts: [...(input.ref ? [{ inlineData: input.ref }] : []), { text }] }],
    config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: input.format } },
  });
  const img = inline(res.modelContent.parts);
  if (!img) throw new AiError("loi_khac", "Model tạo ảnh không trả ảnh (có thể bị chặn bởi bộ lọc nội dung).");
  return `data:${img.mimeType};base64,${img.data}`;
}
