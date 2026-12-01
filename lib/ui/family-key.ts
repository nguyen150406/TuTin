"use client";

// Khóa thiết bị cho tính năng người thân (không có tài khoản): 32 byte ngẫu nhiên trong localStorage.
// Server chỉ lưu HMAC của khóa; mất khóa (xóa dữ liệu trình duyệt) = mất quyền quản lý liên kết trên máy này.

const KEY = "tutin:family-key";

export function getFamilyKey(create = false): string | undefined {
  if (typeof window === "undefined") return undefined;
  let k = localStorage.getItem(KEY) ?? undefined;
  if (!k && create) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    k = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(KEY, k);
  }
  return k;
}
