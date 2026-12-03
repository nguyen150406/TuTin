"use client";

import { useSyncExternalStore } from "react";

// Giỏ hàng Chợ Mẫu: lưu trong localStorage của máy (như sàn thật cho khách chưa đăng nhập), đồng bộ giữa các tab.
// Cùng món + cùng phân loại thì cộng số lượng. Giỏ TuTin soạn cũng đổ vào đây (nguồn "tutin").

export type CartLine = {
  key: string;
  product_id: string;
  options: Record<string, string>;
  quantity: number;
  selected: boolean;
  /** Ai thêm: người dùng hay TuTin soạn giùm. */
  from?: "tutin";
  added_at: number;
};

const KEY = "chomau:cart";
const EVENT = "chomau-cart";
const MAX_QTY = 10;
const EMPTY: CartLine[] = [];

const lineKey = (product_id: string, options: Record<string, string>) =>
  `${product_id}|${Object.entries(options)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("|")}`;

let cache: { raw: string | null; lines: CartLine[] } = { raw: null, lines: EMPTY };

export function readCart(): CartLine[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.lines;
  let lines: CartLine[] = EMPTY;
  try {
    const v = raw ? (JSON.parse(raw) as CartLine[]) : [];
    lines = Array.isArray(v) ? v.filter((l) => l && typeof l.product_id === "string" && l.quantity > 0) : EMPTY;
  } catch {
    lines = EMPTY;
  }
  cache = { raw, lines };
  return lines;
}

function write(lines: CartLine[]) {
  localStorage.setItem(KEY, JSON.stringify(lines));
  window.dispatchEvent(new Event(EVENT));
}

export function addToCart(items: { product_id: string; options: Record<string, string>; quantity?: number; from?: "tutin" }[]): void {
  const lines = [...readCart()];
  for (const it of items) {
    const key = lineKey(it.product_id, it.options);
    const i = lines.findIndex((l) => l.key === key);
    const q = it.quantity ?? 1;
    if (i >= 0) lines[i] = { ...lines[i], quantity: Math.min(MAX_QTY, lines[i].quantity + q), selected: true };
    else lines.unshift({ key, product_id: it.product_id, options: it.options, quantity: Math.min(MAX_QTY, q), selected: true, from: it.from, added_at: Date.now() });
  }
  write(lines);
}

export function updateLine(key: string, patch: Partial<Pick<CartLine, "quantity" | "selected">>): void {
  write(readCart().map((l) => (l.key === key ? { ...l, ...patch, quantity: Math.max(1, Math.min(MAX_QTY, patch.quantity ?? l.quantity)) } : l)));
}

/** Đổi phân loại của một dòng (gộp vào dòng khác nếu trùng món + phân loại). */
export function setLineOptions(key: string, options: Record<string, string>): void {
  const lines = readCart();
  const line = lines.find((l) => l.key === key);
  if (!line) return;
  const nk = lineKey(line.product_id, options);
  if (nk === key) return;
  const other = lines.find((l) => l.key === nk);
  write(
    lines
      .filter((l) => l.key !== nk || !other)
      .map((l) => (l.key === key ? { ...l, key: nk, options, quantity: Math.min(MAX_QTY, l.quantity + (other?.quantity ?? 0)) } : l)),
  );
}

export function setAllSelected(selected: boolean): void {
  write(readCart().map((l) => ({ ...l, selected })));
}

export function removeLines(keys: string[]): void {
  write(readCart().filter((l) => !keys.includes(l.key)));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useCart(): CartLine[] {
  return useSyncExternalStore(subscribe, readCart, () => EMPTY);
}

// ---- "Mua ngay": dòng thanh toán tạm, không đụng tới giỏ ----

const BUY_NOW = "chomau:buy-now";

export function setBuyNow(line: { product_id: string; options: Record<string, string>; quantity: number }): void {
  sessionStorage.setItem(BUY_NOW, JSON.stringify(line));
}

export function takeBuyNow(): { product_id: string; options: Record<string, string>; quantity: number } | undefined {
  try {
    const v = sessionStorage.getItem(BUY_NOW);
    return v ? JSON.parse(v) : undefined;
  } catch {
    return undefined;
  }
}

export function clearBuyNow(): void {
  sessionStorage.removeItem(BUY_NOW);
}

// ---- Yêu thích ----

const FAV = "chomau:favorites";
const FAV_EVENT = "chomau-fav";
let favCache: { raw: string | null; ids: string[] } = { raw: null, ids: [] };

export function readFavorites(): string[] {
  if (typeof window === "undefined") return favCache.ids;
  const raw = localStorage.getItem(FAV);
  if (raw === favCache.raw) return favCache.ids;
  let ids: string[] = [];
  try {
    ids = raw ? (JSON.parse(raw) as string[]).filter((x) => typeof x === "string") : [];
  } catch {}
  favCache = { raw, ids };
  return ids;
}

export function toggleFavorite(id: string): boolean {
  const ids = readFavorites();
  const on = !ids.includes(id);
  localStorage.setItem(FAV, JSON.stringify(on ? [id, ...ids].slice(0, 200) : ids.filter((x) => x !== id)));
  window.dispatchEvent(new Event(FAV_EVENT));
  return on;
}

function subscribeFav(cb: () => void) {
  window.addEventListener(FAV_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(FAV_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const NO_FAV: string[] = [];
export function useFavorites(): string[] {
  return useSyncExternalStore(subscribeFav, readFavorites, () => NO_FAV);
}

// ---- Sổ địa chỉ (chỉ trên máy, không gửi lên server) ----

export type Address = { name: string; phone: string; line: string; area: string };
const ADDR = "chomau:address";

export function readAddress(): Address | undefined {
  try {
    const v = localStorage.getItem(ADDR);
    return v ? (JSON.parse(v) as Address) : undefined;
  } catch {
    return undefined;
  }
}

export function saveAddress(a: Address): void {
  localStorage.setItem(ADDR, JSON.stringify(a));
}
