import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContext } from "@/components/assistant/page-context";
import { ChoMauFrame } from "@/components/cho-mau/frame";
import { ProductBuy } from "@/components/cho-mau/product-buy";
import { Reviews } from "@/components/cho-mau/reviews";
import { ProductTile } from "@/components/cho-mau/storefront";
import { CATEGORIES, PRODUCTS, productById, returnDaysFor, shopFor, similarTo, slugify, toCard } from "@/lib/cho-mau/products";

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: PageProps<"/sp/[id]">): Promise<Metadata> {
  const p = productById((await params).id);
  return { title: p ? `${p.name} – Chợ Mẫu (sàn mô phỏng)` : "Chợ Mẫu (sàn mô phỏng)", robots: { index: false } };
}

export default async function Page({ params }: PageProps<"/sp/[id]">) {
  const p = productById((await params).id);
  if (!p) notFound();
  const cat = CATEGORIES.find((c) => c.key === p.cat);
  const { about, specs, rv, stars, ...rest } = p;
  const similar = similarTo(p);
  const shop = shopFor(p);
  return (
    <ChoMauFrame tabs={false}>
      <PageContext page="product" product_id={p.id} title={p.name} />
      <nav aria-label="Vị trí" className="flex flex-wrap items-center gap-1.5 text-sm text-[#55625f]">
        <Link href="/" className="font-semibold text-[#0f766e] hover:underline">
          Chợ Mẫu
        </Link>
        <span aria-hidden>›</span>
        {cat && (
          <Link href={`/?dm=${cat.key}`} className="font-semibold text-[#0f766e] hover:underline">
            {cat.name}
          </Link>
        )}
      </nav>

      <ProductBuy p={rest} shop={shop} shopSlug={slugify(shop)} returnDays={returnDaysFor(p.cat)} catName={cat?.name} />

      {(specs.length > 0 || about) && (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          {specs.length > 0 && (
            <section className="rounded-2xl border border-[#e1e8e6] bg-white p-4 md:p-6">
              <h2 className="mb-3 text-lg font-extrabold">Thông số</h2>
              <dl className="divide-y divide-[#eef2f1] text-base">
                {specs.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2">
                    <dt className="text-[#55625f]">{k}</dt>
                    <dd className="font-semibold break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {about && (
            <section className={`rounded-2xl border border-[#e1e8e6] bg-white p-4 md:p-6 ${specs.length === 0 ? "md:col-span-2" : ""}`}>
              <h2 className="mb-3 text-lg font-extrabold">Mô tả sản phẩm</h2>
              <p className="max-h-[32rem] overflow-y-auto whitespace-pre-line text-base leading-relaxed text-[#2d4642] [scrollbar-width:thin]">{about}</p>
            </section>
          )}
        </div>
      )}

      <Reviews rating={p.rating} count={p.reviews} stars={stars} reviews={rv ?? []} />

      {similar.length > 0 && (
        <section className="flex flex-col gap-3 pb-20 md:pb-0">
          <h2 className="text-lg font-extrabold">Sản phẩm tương tự</h2>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            {similar.slice(0, 8).map((s) => (
              <li key={s.id}>
                <ProductTile p={toCard(s)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </ChoMauFrame>
  );
}
