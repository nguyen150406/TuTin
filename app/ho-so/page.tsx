import type { Metadata } from "next";
import { ProfilePage } from "@/components/personal/profile-page";
import { env } from "@/lib/env";
import { familyEnabled } from "@/lib/family";

export const metadata: Metadata = { title: "TuTin – Hồ sơ của tôi", robots: { index: false } };

// /ho-so: số đo, kiểu mặc, sở thích (chỉ trên máy) để gợi ý size và tư vấn đúng gu.
export default function Page() {
  return (
    <main className="flex flex-1 flex-col">
      <ProfilePage gemini={env().LLM_PROVIDER === "gemini"} family={familyEnabled()} />
    </main>
  );
}
