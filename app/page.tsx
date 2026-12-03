import { CheckApp } from "@/components/check-app";
import { env } from "@/lib/env";
import { familyEnabled } from "@/lib/family";
import { watchEnabled } from "@/lib/watch";

// Trang chủ = chế độ Người mua (SAA-39/40/41): toàn bộ luồng kiểm tra chạy trên một trang (docs/03 mục 2).
// TRYON_ENABLED và cấu hình canh giá đọc lúc build (trang tĩnh): đổi biến trên Render thì Render tự build lại.
// Đọc ảnh chụp màn hình (F4) chỉ có khi chạy Gemini: model khác thì ẩn nút. Thẻ Người thân chỉ hiện khi máy chủ gửi được email.
export default function Page() {
  return <CheckApp tryOn={env().TRYON_ENABLED} watch={watchEnabled()} imageInput={env().LLM_PROVIDER === "gemini"} family={familyEnabled()} />;
}
