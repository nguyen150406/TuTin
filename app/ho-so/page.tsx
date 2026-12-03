import type { Metadata } from "next";
import { ProfilePage } from "@/components/cho-mau/profile-page";

export const metadata: Metadata = { title: "Hồ sơ của tôi – Chợ Mẫu × TuTin", robots: { index: false } };

export default function Page() {
  return <ProfilePage />;
}
