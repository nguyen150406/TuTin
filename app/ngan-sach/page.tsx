import type { Metadata } from "next";
import { BudgetPage } from "@/components/personal/budget-page";

export const metadata: Metadata = { title: "TuTin – Ngân sách mua sắm", robots: { index: false } };

// /ngan-sach: hạn mức tháng + khoản đã mua (chỉ trên máy).
export default function Page() {
  return (
    <main className="flex flex-1 flex-col">
      <BudgetPage />
    </main>
  );
}
