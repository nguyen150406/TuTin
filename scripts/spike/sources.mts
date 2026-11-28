// SAA-11 spike: mỗi nguồn dữ liệu lấy được gì, mất bao lâu, có bị chặn không.
// Chạy: node scripts/spike/sources.mts [links.json]   (Node 24 chạy thẳng file .ts)
// Gọi nhẹ: tuần tự, nghỉ 1 giây giữa các request, không vượt captcha, không gọi API nội bộ của sàn.
// Bản chính thức của phần đọc link nằm ở SAA-15 (lib/tools/parse-link.ts); file này chỉ để đo.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Link = { group: string; url: string };
type Row = {
  group: string;
  url: string;
  status: number | string;
  ms: number;
  finalUrl: string;
  blocked: boolean;
  platform: string;
  itemId?: string;
  nameFromUrl?: string;
  nameFromPage?: string;
  price?: string;
  rating?: string;
  extra?: string;
};

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- Đọc URL (không cần mạng) --------------------------------------------

function slugToName(slug: string): string {
  return decodeURIComponent(slug).replace(/-+/g, " ").replace(/\s+/g, " ").trim();
}

export function parseUrl(raw: string): { platform: string; itemId?: string; nameFromUrl?: string } {
  const u = new URL(raw);
  const host = u.hostname.replace(/^www\./, "");
  const path = u.pathname;
  if (host.endsWith("shopee.vn")) {
    let m = path.match(/^\/(?:amp\/)?(.+)-i\.(\d+)\.(\d+)/); // /Ten-san-pham-i.<shop>.<item>
    if (m) return { platform: "shopee", itemId: `${m[2]}.${m[3]}`, nameFromUrl: slugToName(m[1]) };
    m = path.match(/^\/product\/(\d+)\/(\d+)/); // /product/<shop>/<item> – không có tên
    if (m) return { platform: "shopee", itemId: `${m[1]}.${m[2]}` };
    return { platform: "shopee" };
  }
  if (host.endsWith("lazada.vn")) {
    const m = path.match(/^\/products\/(.+)-i(\d+)(?:-s\d+)?\.html/);
    if (m) return { platform: "lazada", itemId: m[2], nameFromUrl: slugToName(m[1]) };
    return { platform: "lazada" };
  }
  if (host.endsWith("tiki.vn")) {
    const m = path.match(/^\/(.+)-p(\d+)\.html/);
    if (m) return { platform: "tiki", itemId: m[2], nameFromUrl: slugToName(m[1]) };
    return { platform: "tiki" };
  }
  if (host.endsWith("tiktok.com")) {
    const m = path.match(/\/product\/(\d+)/);
    return { platform: "tiktok", itemId: m?.[1] };
  }
  return { platform: "khac" };
}

// --- Đọc trang ------------------------------------------------------------

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function readPage(html: string) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();
  const og =
    html.match(/property="og:title"\s+content="([^"]*)"/i)?.[1] ??
    html.match(/content="([^"]*)"\s+property="og:title"/i)?.[1];
  let product: Record<string, unknown> | undefined;
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(block[1]);
      const list = Array.isArray(data) ? data : data["@graph"] ?? [data];
      product ??= list.find((x: { "@type"?: string }) => x?.["@type"] === "Product");
    } catch {
      /* ld+json hỏng: bỏ qua */
    }
  }
  const offers = product?.offers as Record<string, unknown> | undefined;
  const rating = product?.aggregateRating as Record<string, unknown> | undefined;
  const text = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
  const visiblePrice = text.match(/\d{1,3}(?:\.\d{3})+\s?(?:₫|đ)/)?.[0];
  const blocked = /security check|captcha_container|just a moment|access denied/i.test(html) && !product;
  const emptyShell = !blocked && !product && !og && !title;
  return {
    name: decode((product?.name as string) ?? og ?? title ?? "").slice(0, 90) || undefined,
    price: (offers?.price ?? offers?.lowPrice)?.toString() ?? visiblePrice,
    rating: rating ? `${rating.ratingValue}★ (${rating.reviewCount ?? rating.ratingCount ?? "?"})` : undefined,
    blocked,
    emptyShell,
    hasLd: Boolean(product),
  };
}

export async function fetchTimed(url: string, accept = "text/html", retry = 1): Promise<{ status: number | string; finalUrl: string; body: string; ms: number }> {
  const t = performance.now();
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: { "User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9", Accept: accept },
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.text();
    return { status: res.status, finalUrl: res.url, body, ms: Math.round(performance.now() - t) };
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    if (retry > 0) {
      await sleep(2000);
      return fetchTimed(url, accept, retry - 1);
    }
    const why = err.cause?.code ?? err.cause?.message ?? err.message;
    return { status: `lỗi: ${why}`, finalUrl: url, body: "", ms: Math.round(performance.now() - t) };
  }
}

// --- Tiki: endpoint công khai trang Tiki dùng (không phải API có tài liệu) -

async function tiki(id: string) {
  const p = await fetchTimed(`https://tiki.vn/api/v2/products/${id}`, "application/json");
  await sleep(1000);
  const r = await fetchTimed(
    `https://tiki.vn/api/v2/reviews?product_id=${id}&limit=20&page=1&sort=score%7Cdesc,id%7Cdesc,stars%7Call`,
    "application/json",
  );
  const d = JSON.parse(p.body || "{}");
  const rv = JSON.parse(r.body || "{}");
  const dated = (rv.data ?? []).filter((x: { created_at?: number }) => x.created_at).length;
  return {
    ms: p.ms + r.ms,
    name: d.name,
    price: d.price?.toString(),
    rating: d.rating_average != null ? `${d.rating_average}★ (${d.review_count})` : undefined,
    extra: `API ${p.status}/${r.status}; người bán: ${d.current_seller?.name ?? "?"}; đã bán ${d.all_time_quantity_sold ?? "?"}; ${rv.paging?.total ?? 0} review, ${dated} có ngày`,
  };
}

// --- Chạy -----------------------------------------------------------------

async function main() {
  const file = process.argv[2] ?? fileURLToPath(new URL("./links.json", import.meta.url));
  const { links } = JSON.parse(readFileSync(file, "utf8")) as { links: Link[] };
  const rows: Row[] = [];
  for (const link of links) {
    const page = await fetchTimed(link.url);
    const parsed = parseUrl(page.finalUrl || link.url);
    const info = readPage(page.body);
    const row: Row = {
      group: link.group,
      url: link.url,
      status: page.status,
      ms: page.ms,
      finalUrl: page.finalUrl,
      blocked: info.blocked,
      ...parsed,
      nameFromPage: info.name,
      price: info.price,
      rating: info.rating,
      extra: info.hasLd ? "có ld+json Product" : info.emptyShell ? "trang chỉ có khung JS, không có dữ liệu" : undefined,
    };
    if (parsed.platform === "tiki" && parsed.itemId) {
      await sleep(1000);
      const t = await tiki(parsed.itemId);
      Object.assign(row, { price: t.price, rating: t.rating, extra: `${t.extra}; ${t.ms} ms` });
    }
    rows.push(row);
    await sleep(1000);
  }

  const cell = (v: unknown) => (v == null || v === "" ? "—" : String(v).replace(/\|/g, "/"));
  console.log("| Nhóm | HTTP | ms | Bị chặn | Sàn / mã | Tên từ URL | Tên từ trang | Giá | Điểm | Ghi chú |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    console.log(
      `| ${r.group} | ${cell(r.status)} | ${r.ms} | ${r.blocked ? "có" : "không"} | ${cell(r.platform)} ${cell(r.itemId)} | ${cell(r.nameFromUrl?.slice(0, 50))} | ${cell(r.nameFromPage?.slice(0, 50))} | ${cell(r.price)} | ${cell(r.rating)} | ${cell(r.extra)} |`,
    );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
