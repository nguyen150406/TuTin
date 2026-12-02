import type { Metadata } from "next";
import { ChoMauOrders } from "@/components/cho-mau";

export const metadata: Metadata = { title: "Chợ Mẫu – sàn mô phỏng để thử TuTin", robots: { index: false } };

// Sàn thương mại điện tử MÔ PHỎNG (lib/cho-mau): nơi TuTin thể hiện việc làm thay người mua qua API của sàn.
export default function Page() {
  return <ChoMauOrders />;
}
