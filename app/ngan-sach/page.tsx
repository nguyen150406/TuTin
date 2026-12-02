import type { Metadata } from "next";
import { BudgetPage } from "@/components/cho-mau/budget-page";

export const metadata: Metadata = { title: "Ngân sách mua sắm – Chợ Mẫu × TuTin", robots: { index: false } };

export default function Page() {
  return <BudgetPage />;
}
