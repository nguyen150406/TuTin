"use client";

import { useSyncExternalStore } from "react";
import { isAdviceRequest } from "@/lib/agent/advice-text";
import { ProfileSchema, type Profile } from "@/lib/personal/profile";
import { lsGet, lsRemove, lsSet } from "./local-store";

// Hồ sơ cá nhân trên máy (localStorage). Không có tài khoản, không lưu ở server.

const KEY = "tutin:profile";
const EVENT = "tutin-profile";
let cache: { raw: string | null; p: Profile | undefined } = { raw: null, p: undefined };

export function readProfile(): Profile | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = lsGet(KEY);
  if (raw === cache.raw) return cache.p;
  let p: Profile | undefined;
  try {
    const v = ProfileSchema.safeParse(raw ? JSON.parse(raw) : undefined);
    p = v.success && Object.keys(v.data).length ? v.data : undefined;
  } catch {
    p = undefined;
  }
  cache = { raw, p };
  return p;
}

/** false = trình duyệt không cho lưu (chặn lưu trữ / đầy bộ nhớ). */
export function saveProfile(p: Profile | undefined): boolean {
  const ok = p && Object.keys(p).length ? lsSet(KEY, JSON.stringify(ProfileSchema.parse(p))) : lsRemove(KEY);
  window.dispatchEvent(new Event(EVENT));
  return ok;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useProfile(): Profile | undefined {
  return useSyncExternalStore(subscribe, readProfile, () => undefined);
}

// Công tắc "Dùng hồ sơ khi tư vấn" (mặc định bật): hồ sơ chỉ gửi kèm câu tư vấn, máy chủ không lưu, không đưa vào kết quả.
const KEY_USE = "tutin:dung-ho-so";

export function readPersonalize(): boolean {
  if (typeof window === "undefined") return true;
  return lsGet(KEY_USE) !== "0";
}

export function setPersonalize(on: boolean): void {
  if (on) lsRemove(KEY_USE);
  else lsSet(KEY_USE, "0");
  window.dispatchEvent(new Event(EVENT));
}

export function usePersonalize(): boolean {
  return useSyncExternalStore(subscribe, readPersonalize, () => true);
}

/** Hồ sơ gửi kèm lượt kiểm: chỉ khi là câu tư vấn, đã có hồ sơ và công tắc đang bật. */
export function profileForRequest(input: string): Profile | undefined {
  if (!input || !isAdviceRequest(input) || !readPersonalize()) return undefined;
  return readProfile();
}

/**
 * Hồ sơ gửi kèm câu trả lời cho câu tư vấn hỏi lại (ngân sách / nhu cầu). Câu gốc có thể không giống câu tư vấn ("áo khoác
 * nữ") nhưng máy chủ đã chuyển sang tư vấn: lúc đó mới biết là tư vấn, nên gửi hồ sơ ở lượt trả lời (nếu công tắc bật).
 */
export function profileForAnswer(kind: string | undefined): Profile | undefined {
  if ((kind !== "ngan_sach" && kind !== "nhu_cau") || !readPersonalize()) return undefined;
  return readProfile();
}

/** Xóa hồ sơ trên máy (giữ lựa chọn công tắc). */
export function clearProfile(): void {
  saveProfile(undefined);
}
