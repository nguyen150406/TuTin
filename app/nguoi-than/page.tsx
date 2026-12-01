import type { Metadata } from "next";
import { FamilyManager } from "@/components/family-manager";
import { familyEnabled } from "@/lib/family";

export const metadata: Metadata = { title: "TuTin – Người thân nhận cảnh báo", robots: { index: false } };

// Trang quản lý người thân (Family Guardian – Consent & Preferences). Cấu hình đọc lúc build như trang chủ.
export default function Page() {
  return <FamilyManager enabled={familyEnabled()} />;
}
