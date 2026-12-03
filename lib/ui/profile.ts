"use client";

import { useSyncExternalStore } from "react";
import { ProfileSchema, type Profile } from "@/lib/personal/profile";

// Hồ sơ cá nhân trên máy (localStorage). Không có tài khoản, không lưu ở server.

const KEY = "tutin:profile";
const EVENT = "tutin-profile";
let cache: { raw: string | null; p: Profile | undefined } = { raw: null, p: undefined };

export function readProfile(): Profile | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = localStorage.getItem(KEY);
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

export function saveProfile(p: Profile | undefined): void {
  if (p && Object.keys(p).length) localStorage.setItem(KEY, JSON.stringify(ProfileSchema.parse(p)));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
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
