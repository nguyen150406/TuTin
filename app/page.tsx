import { CheckApp } from "@/components/check-app";
import { env } from "@/lib/env";

// Trang chủ (SAA-39/40/41): toàn bộ luồng kiểm tra chạy trên một trang (docs/03 mục 2).
// TRYON_ENABLED đọc lúc build (trang tĩnh): đổi biến trên Render thì Render tự build lại.
export default function Page() {
  return <CheckApp tryOn={env().TRYON_ENABLED} />;
}
