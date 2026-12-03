"use client";

import { useSyncExternalStore } from "react";

// Kho nhỏ trên localStorage, đồng bộ giữa các tab và các thành phần (useSyncExternalStore).

export function localStore<T>(key: string, parse: (raw: unknown) => T | undefined) {
  const event = `local:${key}`;
  let cache: { raw: string | null; v: T | undefined } = { raw: null, v: undefined };
  const read = (): T | undefined => {
    if (typeof window === "undefined") return undefined;
    const raw = localStorage.getItem(key);
    if (raw === cache.raw) return cache.v;
    let v: T | undefined;
    try {
      v = raw ? parse(JSON.parse(raw)) : undefined;
    } catch {
      v = undefined;
    }
    cache = { raw, v };
    return v;
  };
  const write = (v: T | undefined) => {
    if (v === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
    window.dispatchEvent(new Event(event));
  };
  const subscribe = (cb: () => void) => {
    window.addEventListener(event, cb);
    window.addEventListener("storage", cb);
    return () => {
      window.removeEventListener(event, cb);
      window.removeEventListener("storage", cb);
    };
  };
  const use = () => useSyncExternalStore(subscribe, read, () => undefined);
  return { read, write, use };
}
