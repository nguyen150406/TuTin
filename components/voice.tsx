"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { IconMic } from "./icons";

// Nhập bằng giọng nói (SAA-42): Web Speech API, tiếng Việt (vi-VN). Chrome (và Safari mới) có; trình duyệt khác ẩn nút.
// Âm thanh do trình duyệt gửi đi nhận dạng; TuTin chỉ nhận chữ.

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const noop = () => () => {};
/** Có nhận dạng giọng nói không. Lúc dựng ở server coi như không (nút chỉ hiện sau khi gắn). */
export const useSpeechSupported = () => useSyncExternalStore(noop, () => Boolean(recognitionCtor()), () => false);

const ERRORS: Record<string, string> = {
  "not-allowed": "Bạn chưa cho phép dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang để bật.",
  "service-not-allowed": "Bạn chưa cho phép dùng micro. Bấm biểu tượng ổ khóa cạnh địa chỉ trang để bật.",
  "no-speech": "Chưa nghe thấy gì. Bấm Nói rồi đọc tên món nhé.",
  "audio-capture": "Không tìm thấy micro trên máy.",
  network: "Cần có mạng để nhận giọng nói.",
};

/**
 * Nút "Nói": bấm để nghe, bấm lần nữa để dừng. Chữ nghe được gửi qua onText (cả lúc đang nói, để người dùng thấy ngay);
 * `final` = true khi câu đã xong.
 */
export function VoiceButton({ onText, onError }: { onText: (text: string, final: boolean) => void; onError: (message: string | undefined) => void }) {
  const supported = useSpeechSupported();
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => () => rec.current?.abort(), []);

  if (!supported) return null;

  const toggle = () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "vi-VN";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      let text = "";
      let final = false;
      for (let i = 0; i < e.results.length; i++) {
        text += e.results[i][0].transcript;
        final = e.results[i].isFinal;
      }
      onText(text.trim(), final);
    };
    r.onerror = (e) => {
      if (e.error !== "aborted") onError(ERRORS[e.error] ?? "Không nghe được, bạn gõ tay giúp nhé.");
    };
    r.onend = () => setListening(false);
    rec.current = r;
    onError(undefined);
    try {
      r.start();
      setListening(true);
    } catch {
      onError("Không bật được micro, bạn gõ tay giúp nhé.");
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={listening}
      className={`inline-flex min-h-12 items-center gap-2 rounded-md px-3.5 text-base font-semibold transition-colors ${
        listening ? "bg-stop text-white" : "border border-line-strong bg-surface text-ink hover:border-ink hover:bg-surface-alt"
      }`}
    >
      <span className="relative flex size-5 items-center justify-center">
        {listening && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-stop/30 motion-reduce:animate-none" />}
        <IconMic className="relative size-5" />
      </span>
      {listening ? "Đang nghe… bấm để dừng" : "Nói"}
    </button>
  );
}
