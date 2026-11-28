// SAA-11 spike: Tavily tìm được trang nhà bán lẻ nào, mất bao lâu; đọc thử trang đầu bằng readPage.
// Chạy: node --env-file=.env.local scripts/spike/search.mts
// Tốn 2 lượt Tavily mỗi món (một lần lọc tên miền tier 1–2, một lần không lọc). 5 món = 10 lượt.

import { fetchTimed, readPage, sleep } from "./sources.mts";

const TIER2 = [
  "thegioididong.com",
  "dienmayxanh.com",
  "fptshop.com.vn",
  "cellphones.com.vn",
  "hoanghamobile.com",
  "hasaki.vn",
  "nhathuoclongchau.com.vn",
  "pharmacity.vn",
  "bachhoaxanh.com",
  "tiki.vn",
];

const ITEMS = [
  "Tai nghe Xiaomi Redmi Buds 6 Play",
  "Nồi chiên không dầu Tefal EY401D15 4.2 lít",
  "Kem chống nắng La Roche-Posay Anthelios XL SPF50+ 50ml",
  "iPhone 16 128GB",
  "Sữa rửa mặt CeraVe Foaming Cleanser 236ml",
];

type Hit = { title: string; url: string; content?: string };

async function tavily(query: string, domains?: string[]) {
  const t = performance.now();
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.SEARCH_API_KEY}` },
    body: JSON.stringify({
      query: `${query} giá`,
      search_depth: "basic",
      topic: "general",
      country: "vietnam",
      max_results: 5,
      ...(domains ? { include_domains: domains } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { results?: Hit[]; detail?: unknown };
  return { status: res.status, ms: Math.round(performance.now() - t), hits: data.results ?? [], err: data.detail };
}

const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");

if (!process.env.SEARCH_API_KEY) {
  console.error("Thiếu SEARCH_API_KEY trong .env.local");
  process.exit(1);
}

for (const item of ITEMS) {
  console.log(`\n## ${item}`);
  for (const [label, domains] of [["lọc tier 1–2", TIER2], ["không lọc", undefined]] as const) {
    const r = await tavily(item, domains ? [...domains] : undefined);
    console.log(`- Tavily (${label}): HTTP ${r.status}, ${r.ms} ms, ${r.hits.length} kết quả${r.err ? `, lỗi ${JSON.stringify(r.err).slice(0, 120)}` : ""}`);
    for (const h of r.hits) console.log(`  - ${host(h.url)} · ${h.title.slice(0, 70)} · ${h.url}`);
    await sleep(1000);
  }
  // Đọc thử 2 trang đầu của kết quả có lọc (giống read_page).
  const first = (await tavily(item, [...TIER2])).hits.slice(0, 2);
  for (const h of first) {
    const page = await fetchTimed(h.url);
    const info = readPage(page.body);
    console.log(`  → read_page ${host(h.url)}: HTTP ${page.status}, ${page.ms} ms, giá ${info.price ?? "—"}, điểm ${info.rating ?? "—"}${info.hasLd ? ", ld+json" : ""}${info.blocked ? ", BỊ CHẶN" : ""}`);
    await sleep(1000);
  }
}
