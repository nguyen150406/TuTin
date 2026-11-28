import type { Metadata } from "next";
import { MessagePage } from "@/components/message-page";

export const metadata: Metadata = { title: "TuTin – Không có trang này", robots: { index: false } };

export default function NotFound() {
  return <MessagePage title="Không có trang này">Link có thể bị gõ sai. Bạn về trang chủ rồi dán link sản phẩm để TuTin kiểm tra nhé.</MessagePage>;
}
