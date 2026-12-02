import type { Metadata } from "next";
import { ChoMauOrderDetail } from "@/components/cho-mau";
import { CATALOG } from "@/lib/cho-mau/catalog";

export const metadata: Metadata = { title: "Chi tiết đơn – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

export function generateStaticParams() {
  return CATALOG.map((o) => ({ id: o.id }));
}

export default async function Page({ params }: PageProps<"/cho-mau/don/[id]">) {
  const { id } = await params;
  return <ChoMauOrderDetail id={id} />;
}
