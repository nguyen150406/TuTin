import type { Metadata } from "next";
import { FavoritesPage } from "@/components/cho-mau/favorites-page";

export const metadata: Metadata = { title: "Yêu thích – Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };

export default function Page() {
  return <FavoritesPage />;
}
