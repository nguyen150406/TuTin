"use client";

import { useEffect, useSyncExternalStore } from "react";

// Tài khoản TuTin đang đăng nhập, dùng chung cho đầu trang, trang tài khoản và Kênh người bán (một lần gọi /toi).
// undefined = đang hỏi máy chủ, null = chưa đăng nhập.

export type Account = { id: string; email: string; shop_name: string; is_demo: boolean };

let current: Account | null | undefined;
let inflight: Promise<void> | undefined;
const subs = new Set<() => void>();

export function setAccount(a: Account | null) {
  current = a;
  subs.forEach((f) => f());
}

export function refreshAccount(): Promise<void> {
  inflight ??= fetch("/api/ban-hang/toi", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : { account: null }))
    .then((d: { account?: Account | null }) => setAccount(d.account ?? null))
    .catch(() => setAccount(null))
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}

export function useAccount(): Account | null | undefined {
  const value = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => current,
    () => undefined,
  );
  useEffect(() => {
    if (current === undefined) void refreshAccount();
  }, []);
  return value;
}

export async function logoutAccount() {
  await fetch("/api/ban-hang/dang-xuat", { method: "POST" }).catch(() => {});
  setAccount(null);
}
