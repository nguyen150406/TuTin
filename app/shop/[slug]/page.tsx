import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContext } from "@/components/assistant/page-context";
import { ChoMauFrame } from "@/components/cho-mau/frame";
import { ProductTile } from "@/components/cho-mau/storefront";
import { IconStar, IconStore } from "@/components/icons";
import { CATEGORIES, productsOfShop, returnDaysFor, SHOP_NAMES, toCard } from "@/lib/cho-mau/products";

// Trang shop (hư cấu) trên sàn mô phỏng: các món shop đang bán, điểm đánh giá trung bình, chính sách trả hàng.

const soldText = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}k` : String(n));

export function generateStaticParams() {
  return [...SHOP_NAMES.keys()].filter((slug) => productsOfShop(slug).length > 0).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/shop/[slug]">): Promise<Metadata> {
  const name = SHOP_NAMES.get((await params).slug);
  return { title: name ? `${name} – Chợ Mẫu (sàn mô phỏng)` : "Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };
}

export default async function Page({ params }: PageProps<"/shop/[slug]">) {
  const { slug } = await params;
  const name = SHOP_NAMES.get(slug);
  const items = productsOfShop(slug);
  if (!name || !items.length) notFound();
  const rated = items.filter((p) => p.rating && p.reviews);
  const reviews = rated.reduce((s, p) => s + p.reviews, 0);
  const avg = reviews ? rated.reduce((s, p) => s + (p.rating ?? 0) * p.reviews, 0) / reviews : undefined;
  const sold = items.reduce((s, p) => s + p.sold, 0);
  const cats = [...new Set(items.map((p) => p.cat))].map((k) => CATEGORIES.find((c) => c.key === k)?.name ?? k);
  const days = Math.max(...items.map((p) => returnDaysFor(p.cat)));
  const cards = items.sort((a, b) => b.sold - a.sold).map(toCard);
  return (
    <ChoMauFrame>
      <PageContext page="shop" title={name} />
      <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4 md:flex-row md:items-center md:justify-between md:p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#e6f4f1] text-[#0f766e]">
            <IconStore className="size-7" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-[-0.02em]">{name}</h1>
            <p className="text-base text-[#55625f]">{cats.join(" · ")}</p>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-4 text-center md:text-right">
          <div>
            <dt className="text-sm text-[#55625f]">Sản phẩm</dt>
            <dd className="text-lg font-extrabold">{items.length}</dd>
          </div>
          <div>
            <dt className="text-sm text-[#55625f]">Đánh giá</dt>
            <dd className="flex items-center justify-center gap-1 text-lg font-extrabold md:justify-end">
              {avg ? (
                <>
                  <IconStar className="size-4 fill-[#f59e0b] text-[#f59e0b]" />
                  {avg.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}
                </>
              ) : (
                "–"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-[#55625f]">Đã bán</dt>
            <dd className="text-lg font-extrabold">{soldText(sold)}</dd>
          </div>
        </dl>
      </section>
      <p className="text-sm text-[#55625f]">Shop hư cấu trên sàn mô phỏng. Trả hàng trong {days} ngày kể từ khi nhận. Sản phẩm, giá và đánh giá lấy từ Tiki.</p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((p, i) => (
          <li key={p.id}>
            <ProductTile p={p} eager={i < 5} />
          </li>
        ))}
      </ul>
    </ChoMauFrame>
  );
}
