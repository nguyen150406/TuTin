import type { Metadata } from "next";
import { Suspense } from "react";
import { ChoMauOrderDetail } from "@/components/cho-mau/orders";

export const metadata: Metadata = { title: "Chi tiết đơn – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

// Đơn tự đặt có mã sinh lúc chạy nên không dựng sẵn được; đọc mã trong Suspense, phần còn lại tải ở trình duyệt.
async function Detail({ params }: { params: PageProps<"/cho-mau/don/[id]">["params"] }) {
  const { id } = await params;
  return <ChoMauOrderDetail id={id} />;
}

export default function Page({ params }: PageProps<"/cho-mau/don/[id]">) {
  return (
    <Suspense fallback={null}>
      <Detail params={params} />
    </Suspense>
  );
}
