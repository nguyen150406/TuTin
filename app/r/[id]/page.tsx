import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagePage } from "@/components/message-page";
import { SharedView } from "@/components/shared-view";
import { env } from "@/lib/env";
import { loadShared } from "@/lib/check/shared";
import { VERDICT_LABEL } from "@/lib/ui/check-state";
import { watchEnabled } from "@/lib/watch";

// Trang chia sẻ kết quả (SAA-36, docs/03 mục 3.6). Link không hết hạn: kết quả lưu trong Postgres, không xóa.
// Ảnh xem trước: ./opengraph-image.tsx. Zalo / Facebook đọc thẻ og trong <head> (next.config: htmlLimitedBots).

export async function generateMetadata({ params }: PageProps<"/r/[id]">): Promise<Metadata> {
  const { id } = await params;
  const shared = await loadShared(id);
  const base = env().APP_URL ? new URL(env().APP_URL!) : undefined;
  if (!shared) return { title: "TuTin – Không tìm thấy kết quả", robots: { index: false }, metadataBase: base };
  const r = shared.result;
  const title = `${VERDICT_LABEL[r.verdict]}: ${r.product.name}`;
  return {
    title: `${title} – TuTin`,
    description: r.headline,
    metadataBase: base,
    robots: { index: false }, // trang của từng người, không cho máy tìm kiếm liệt kê
    openGraph: { title, description: `${r.headline} · TuTin kiểm tra giúp trước khi mua`, siteName: "TuTin", type: "article", locale: "vi_VN" },
  };
}

async function Shared({ params }: { params: PageProps<"/r/[id]">["params"] }) {
  const { id } = await params;
  const shared = await loadShared(id);
  if (!shared) {
    return <MessagePage title="Không tìm thấy kết quả này">Link có thể bị sai, hoặc lượt kiểm chưa xong. Bạn dán link sản phẩm để TuTin kiểm tra lại nhé.</MessagePage>;
  }
  return <SharedView id={shared.id} result={shared.result} checkedAt={shared.checkedAt} tryOn={env().TRYON_ENABLED} watch={watchEnabled()} />;
}

export default function Page({ params }: PageProps<"/r/[id]">) {
  return (
    <Suspense fallback={<p className="px-5 pt-16 text-center text-lg text-stone-600">Đang mở kết quả…</p>}>
      <Shared params={params} />
    </Suspense>
  );
}
