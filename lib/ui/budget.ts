"use client";

import { useSyncExternalStore } from "react";
import { BudgetSchema, PurchaseSchema, trimPurchases, type Budget, type Purchase } from "@/lib/personal/budget";

// Ngân sách và khoản đã mua trên máy (localStorage). Không có ở máy chủ, không gắn tài khoản (spec cá nhân hóa 03/12).

const KEY_BUDGET = "tutin:ngan-sach";
const KEY_BUY = "tutin:da-mua";
const EVENT = "tutin-ngan-sach";
const NONE: Purchase[] = [];

let budgetCache: { raw: string | null; v: Budget | undefined } = { raw: null, v: undefined };
let buyCache: { raw: string | null; v: Purchase[] } = { raw: null, v: NONE };

function parse<T>(raw: string | null, fn: (x: unknown) => T, fallback: T): T {
  try {
    return raw ? fn(JSON.parse(raw)) : fallback;
  } catch {
    return fallback;
  }
}

export function readBudget(): Budget | undefined {
  if (typeof window === "undefined") return undefined;
  const raw = localStorage.getItem(KEY_BUDGET);
  if (raw !== budgetCache.raw) {
    const v = parse(raw, (x) => BudgetSchema.safeParse(x), undefined);
    budgetCache = { raw, v: v?.success && v.data.monthly ? v.data : undefined };
  }
  return budgetCache.v;
}

export function readPurchases(): Purchase[] {
  if (typeof window === "undefined") return NONE;
  const raw = localStorage.getItem(KEY_BUY);
  if (raw !== buyCache.raw) {
    const list = parse(raw, (x) => (Array.isArray(x) ? x : []), [] as unknown[]);
    buyCache = { raw, v: list.flatMap((x) => (PurchaseSchema.safeParse(x).success ? [x as Purchase] : [])) };
  }
  return buyCache.v;
}

const changed = () => window.dispatchEvent(new Event(EVENT));

export function saveBudget(b: Budget | undefined): void {
  if (b?.monthly) localStorage.setItem(KEY_BUDGET, JSON.stringify(BudgetSchema.parse(b)));
  else localStorage.removeItem(KEY_BUDGET);
  changed();
}

function writePurchases(list: Purchase[]): void {
  if (list.length) localStorage.setItem(KEY_BUY, JSON.stringify(trimPurchases(list, new Date())));
  else localStorage.removeItem(KEY_BUY);
  changed();
}

export function addPurchase(p: Omit<Purchase, "id" | "at"> & { at?: string }): Purchase {
  const item = PurchaseSchema.parse({ ...p, id: crypto.randomUUID(), at: p.at ?? new Date().toISOString() });
  writePurchases([item, ...readPurchases()]);
  return item;
}

export function removePurchase(id: string): void {
  writePurchases(readPurchases().filter((p) => p.id !== id));
}

/** Xóa sạch ngân sách và khoản đã mua trên máy. */
export function clearBudgetData(): void {
  localStorage.removeItem(KEY_BUDGET);
  localStorage.removeItem(KEY_BUY);
  changed();
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useBudget(): Budget | undefined {
  return useSyncExternalStore(subscribe, readBudget, () => undefined);
}

export function usePurchases(): Purchase[] {
  return useSyncExternalStore(subscribe, readPurchases, () => NONE);
}
