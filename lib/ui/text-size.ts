"use client";

import { useSyncExternalStore } from "react";
import { TEXT_SIZE_KEY as KEY } from "./text-size-boot";

// Chữ lớn 125% dùng chung cho mọi trang và cả hai chế độ (spec khung chung, mục 1): một lựa chọn trong localStorage,
// phóng cỡ chữ gốc của trang nên mọi cỡ chữ theo rem (Tailwind) cùng to lên.

let large: boolean | undefined;
const subs = new Set<() => void>();

function apply() {
  document.documentElement.style.fontSize = large ? "125%" : "";
}

function read(): boolean {
  if (large === undefined) {
    try {
      large = localStorage.getItem(KEY) === "1";
    } catch {
      large = false;
    }
    apply();
  }
  return large;
}

export function toggleLargeText() {
  large = !read();
  try {
    localStorage.setItem(KEY, large ? "1" : "0");
  } catch {
    /* chế độ riêng tư: chỉ đổi trong phiên */
  }
  apply();
  subs.forEach((f) => f());
}

export function useLargeText(): [boolean, () => void] {
  const value = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    read,
    () => false,
  );
  return [value, toggleLargeText];
}
