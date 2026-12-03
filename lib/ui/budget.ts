"use client";

import { useSyncExternalStore } from "react";
import { BudgetSchema, PurchaseSchema, trimPurchases, type Budget, type Purchase } from "@/lib/personal/budget";
import { lsGet, lsRemove, lsSet } from "./local-store";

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
  const raw = lsGet(KEY_BUDGET);
  if (raw !== budgetCache.raw) {
    const v = parse(raw, (x) => BudgetSchema.safeParse(x), undefined);
    budgetCache = { raw, v: v?.success && v.data.monthly ? v.data : undefined };
  }
  return budgetCache.v;
}

export function readPurchases(): Purchase[] {
  if (typeof window === "undefined") return NONE;
  const raw = lsGet(KEY_BUY);
  if (raw !== buyCache.raw) {
    const list = parse(raw, (x) => (Array.isArray(x) ? x : []), [] as unknown[]);
    buyCache = { raw, v: list.flatMap((x) => (PurchaseSchema.safeParse(x).success ? [x as Purchase] : [])) };
  }
  return buyCache.v;
}

const changed = () => window.dispatchEvent(new Event(EVENT));

/** false = trình duyệt không cho lưu (chặn lưu trữ / đầy bộ nhớ). */
export function saveBudget(b: Budget | undefined): boolean {
  const ok = b?.monthly ? lsSet(KEY_BUDGET, JSON.stringify(BudgetSchema.parse(b))) : lsRemove(KEY_BUDGET);
  changed();
  return ok;
}

function writePurchases(list: Purchase[]): boolean {
  const ok = list.length ? lsSet(KEY_BUY, JSON.stringify(trimPurchases(list, new Date()))) : lsRemove(KEY_BUY);
  changed();
  return ok;
}

/** Khoản vừa ghi; undefined = trình duyệt không cho lưu. */
export function addPurchase(p: Omit<Purchase, "id" | "at"> & { at?: string }): Purchase | undefined {
  // Một lượt kiểm chỉ ghi một lần (bấm 2 lần, hay 2 tab cùng mở kết quả).
  const dup = p.check_id ? readPurchases().find((x) => x.check_id === p.check_id) : undefined;
  if (dup) return dup;
  // Link món chỉ để tham khảo: quá dài / không phải http(s) (ảnh chụp "tutin:anh-chup") thì bỏ, vẫn ghi tên + giá.
  const url = p.url && /^https?:\/\//i.test(p.url) && p.url.length <= 2000 ? p.url : undefined;
  const item = PurchaseSchema.parse({ ...p, url, id: crypto.randomUUID(), at: p.at ?? new Date().toISOString() });
  return writePurchases([item, ...readPurchases()]) ? item : undefined;
}

export function removePurchase(id: string): boolean {
  return writePurchases(readPurchases().filter((p) => p.id !== id));
}

/** Xóa sạch ngân sách và khoản đã mua trên máy. */
export function clearBudgetData(): void {
  lsRemove(KEY_BUDGET);
  lsRemove(KEY_BUY);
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
