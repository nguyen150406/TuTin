import type { Metadata } from "next";
import { Suspense } from "react";
import { FamilyConsent } from "@/components/family-consent";

export const metadata: Metadata = { title: "TuTin – Nhận cảnh báo cho người thân", robots: { index: false } };

async function Consent({ searchParams }: { searchParams: PageProps<"/nguoi-than/xac-nhan">["searchParams"] }) {
  const t = (await searchParams).t;
  return <FamilyConsent token={typeof t === "string" ? t : ""} />;
}

export default function Page({ searchParams }: PageProps<"/nguoi-than/xac-nhan">) {
  return (
    <Suspense>
      <Consent searchParams={searchParams} />
    </Suspense>
  );
}
