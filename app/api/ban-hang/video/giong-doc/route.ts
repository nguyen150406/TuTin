import { z } from "zod";
import { sellerMediaAi } from "@/lib/ban-hang/ai/gemini";
import { bhError, limitPerIp, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { speak, VOICES, type VoiceKey } from "@/lib/ban-hang/video-ai";

const Body = z.object({
  text: z.string().trim().min(1, "Thiếu lời đọc").max(300),
  voice: z.enum(Object.keys(VOICES) as [VoiceKey, ...VoiceKey[]]).default("nu_tre"),
});

// POST {text, voice} → audio/wav: lời đọc một cảnh video bằng Gemini TTS.
export async function POST(req: Request) {
  try {
    await requireAccount();
    const b = await parseBody(req, Body);
    await limitPerIp(req, "tts", 400);
    const wav = await speak(sellerMediaAi(), b.text, b.voice);
    return new Response(new Uint8Array(wav), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return bhError(e, "video_tts");
  }
}
