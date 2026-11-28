import type { Metadata } from "next";
import { Suspense } from "react";
import { CancelWatch } from "@/components/cancel-watch";

export const metadata: Metadata = { title: "TuTin – Hủy canh giá", robots: { index: false } };

async function Cancel({ searchParams }: { searchParams: PageProps<"/huy-canh-gia">["searchParams"] }) {
  const t = (await searchParams).t;
  return <CancelWatch token={typeof t === "string" ? t : ""} />;
}

export default function Page({ searchParams }: PageProps<"/huy-canh-gia">) {
  return (
    <Suspense>
      <Cancel searchParams={searchParams} />
    </Suspense>
  );
}
