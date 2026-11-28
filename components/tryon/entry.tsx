"use client";

import type { CheckResult } from "@/lib/schema/check";

// THUỘC MODULE TRYON (B) – docs/02 mục 14.2, 14.3. Bản giữ chỗ do A tạo để gắn vào thẻ kết quả;
// B thay toàn bộ nội dung file này (giữ nguyên tên export và props).
// Thẻ kết quả chỉ render component này khi TRYON_ENABLED và product.category là ngành hàng thử được.

export function TryOnEntry({ result }: { result: CheckResult; checkId?: string }) {
  void result;
  return null;
}
