import type { Platform } from "@/lib/schema/check";
import { FetchError, safeFetch, type SafeFetchOptions } from "./http";

// Công cụ đọc link (SAA-15, docs/02 mục 3 bước 0). Chạy bằng code, không gọi LLM.
// Kết quả spike SAA-11 (docs/09): tên lấy từ URL với Shopee (dạng -i.<shop>.<item>), Tiki, Lazada;
// TikTok và Shopee dạng /product/<shop>/<item> không có tên → runner hỏi người dùng.

export type ParsedLink = {
  platform: Platform;
  /** Shopee: "<shop>.<item>"; Tiki / Lazada / TikTok: mã sản phẩm. */
  item_id?: string;
  /** Tên đoán từ URL; có thể không dấu (Lazada). Không có thì phải hỏi người dùng. */
  name_guess?: string;
  canonical_url: string;
  /** URL người dùng dán (trước khi mở link rút gọn). */
  input_url: string;
  /** Link rút gọn đã mở được. */
  resolved: boolean;
  /** Người dùng gõ tên món, không có link (PRD mục 6A): không có trang gốc, chỉ tìm theo tên. */
  name_only?: boolean;
};

/** Các tên miền link rút gọn được phép mở (đi theo chuyển hướng). */
const SHORT_HOSTS = [
  "s.shopee.vn",
  "shp.ee",
  "shope.ee",
  "vt.tiktok.com",
  "vm.tiktok.com",
  "s.lazada.vn",
  "c.lazada.vn",
  "ti.ki",
];

const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
const endsWith = (h: string, d: string) => h === d || h.endsWith(`.${d}`);

/** Lấy URL đầu tiên trong chữ người dùng dán (vd "Xem cái này nè https://s.shopee.vn/abc"). */
export function extractUrl(text: string): string | undefined {
  const m = text.match(/https?:\/\/[^\s<>"'“”]+/i);
  if (m) return m[0].replace(/[),.;!?]+$/, "");
  // Link dán thiếu https:// (vd "fptshop.com.vn/dien-thoai/iphone-15"): trước 03/12 bị tìm như một tên món.
  const bare =
    text.match(/\b((?:[a-z0-9-]+\.)*(?:shopee\.vn|shp\.ee|tiktok\.com|lazada\.vn|tiki\.vn|ti\.ki)\/[^\s<>"']*)/i) ??
    text.match(/(?<![\p{L}\d@.-])((?:[a-z0-9-]+\.)+(?:com\.vn|vn|com|net)\/[^\s<>"']*)/iu);
  return bare ? `https://${bare[1].replace(/[),.;!?]+$/, "")}` : undefined;
}

export function isShortLink(raw: string): boolean {
  try {
    // Link rút gọn Shopee có tiền tố vùng: vn.shp.ee, id.shp.ee…
    const h = host(new URL(raw));
    return SHORT_HOSTS.some((d) => endsWith(h, d));
  } catch {
    return false;
  }
}

function slugToName(slug: string): string | undefined {
  let s = slug;
  try {
    s = decodeURIComponent(slug);
  } catch {
    /* slug có % lạ: dùng nguyên văn */
  }
  const name = s.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim();
  return name.length >= 3 ? name : undefined;
}

/** Đọc URL đầy đủ (đã mở link rút gọn) → sàn, mã, tên. Không gọi mạng. */
export function parseProductUrl(raw: string): Omit<ParsedLink, "input_url" | "resolved"> | undefined {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return undefined;
  }
  const h = host(u);
  const path = u.pathname;

  if (endsWith(h, "shopee.vn")) {
    let m = path.match(/^\/(?:amp\/)?(.+)-i\.(\d+)\.(\d+)\/?$/);
    if (m) {
      return {
        platform: "shopee",
        item_id: `${m[2]}.${m[3]}`,
        name_guess: slugToName(m[1]),
        canonical_url: `https://shopee.vn/product/${m[2]}/${m[3]}`,
      };
    }
    m = path.match(/^\/product\/(\d+)\/(\d+)/);
    if (m) return { platform: "shopee", item_id: `${m[1]}.${m[2]}`, canonical_url: `https://shopee.vn/product/${m[1]}/${m[2]}` };
    m = path.match(/^\/[^/]+\/(\d+)\/(\d+)\/?$/); // /<shopname>/<shop>/<item>
    if (m) return { platform: "shopee", item_id: `${m[1]}.${m[2]}`, canonical_url: `https://shopee.vn/product/${m[1]}/${m[2]}` };
    return undefined;
  }

  if (endsWith(h, "lazada.vn")) {
    const m = path.match(/^\/products\/(?:pdp-)?(.+?)-i(\d+)(?:-s\d+)?\.html/);
    if (m) {
      return {
        platform: "lazada",
        item_id: m[2],
        name_guess: slugToName(m[1]),
        canonical_url: `https://www.lazada.vn${path}`,
      };
    }
    return undefined;
  }

  if (endsWith(h, "tiki.vn")) {
    const m = path.match(/^\/(.+)-p(\d+)\.html/);
    if (m) return { platform: "tiki", item_id: m[2], name_guess: slugToName(m[1]), canonical_url: `https://tiki.vn${path}` };
    const id = u.searchParams.get("spid") ?? path.match(/\/p(\d+)/)?.[1];
    if (id && /^\d+$/.test(id)) return { platform: "tiki", item_id: id, canonical_url: `https://tiki.vn/p${id}.html` };
    return undefined;
  }

  if (endsWith(h, "tiktok.com")) {
    const m = path.match(/\/product\/(\d+)/) ?? path.match(/\/pdp\/(?:[^/]+\/)?(\d{10,})/);
    if (m) {
      // Link chia sẻ đôi khi kèm og_info (JSON có title) trong query.
      let name: string | undefined;
      const og = u.searchParams.get("og_info");
      if (og) {
        try {
          const t = (JSON.parse(og) as { title?: unknown }).title;
          if (typeof t === "string" && t.trim().length >= 3) name = t.trim();
        } catch {
          /* og_info hỏng: bỏ qua */
        }
      }
      return { platform: "tiktok", item_id: m[1], name_guess: name, canonical_url: `https://www.tiktok.com/view/product/${m[1]}` };
    }
    return undefined;
  }

  return { platform: "khac", canonical_url: u.toString(), name_guess: retailSlugName(path) };
}

/**
 * Tên đoán từ đường dẫn trang nhà bán lẻ (".../dtdd/iphone-15-128gb", ".../kem-chong-nang-...-50ml-12345.html").
 * Trang chặn đọc (TGDĐ / FPT Shop từ Vercel) thì đây là cái tên duy nhất để tìm nơi bán khác; đọc được trang thì tên trên trang thắng.
 */
function retailSlugName(path: string): string | undefined {
  const last = path.split("/").filter(Boolean).at(-1);
  if (!last) return undefined;
  const name = slugToName(last.replace(/\.(html?|php|aspx?)$/i, "").replace(/-(p|i|sp)?\d{4,}$/i, ""));
  if (!name || !/\p{L}/u.test(name)) return undefined;
  return name.split(" ").length >= 2 || /\d/.test(name) ? name : undefined;
}

export class LinkError extends Error {
  constructor(
    message: string,
    readonly code: "khong_co_link" | "link_khong_ho_tro" | "khong_mo_duoc",
  ) {
    super(message);
  }
}

/**
 * Bước 0: lấy link trong chữ người dùng, mở link rút gọn, đọc sàn / mã / tên.
 * Link của sàn nhưng không nhận ra dạng (vd trang danh mục) → LinkError link_khong_ho_tro.
 */
export async function parseLink(text: string, opts: Pick<SafeFetchOptions, "fetchImpl" | "resolve"> = {}): Promise<ParsedLink> {
  const input = extractUrl(text);
  if (!input) throw new LinkError("Không thấy link trong nội dung", "khong_co_link");

  let finalUrl = input;
  let resolved = false;
  if (isShortLink(input)) {
    try {
      const res = await safeFetch(input, { ...opts, headOnly: true, timeoutMs: 5000, maxRedirects: 5 });
      finalUrl = res.url;
      resolved = res.redirects.length > 0;
    } catch (e) {
      const why = e instanceof FetchError ? e.message : String(e);
      throw new LinkError(`Không mở được link rút gọn (${why})`, "khong_mo_duoc");
    }
  }

  const parsed = parseProductUrl(finalUrl);
  if (!parsed) throw new LinkError("Link này không phải trang một sản phẩm", "link_khong_ho_tro");
  return { ...parsed, input_url: input, resolved };
}

/**
 * Chữ không có link nhưng giống tên một món (≥ 2 từ hoặc có chữ + số, 4–200 ký tự) → tìm theo tên.
 * Quá ngắn / chỉ ký hiệu → undefined (giao diện xin link).
 */
export function nameOnlyLink(text: string): ParsedLink | undefined {
  const name = text.replace(/\s+/g, " ").trim();
  if (name.length < 4 || name.length > 200 || !/\p{L}/u.test(name)) return undefined;
  if (name.split(" ").length < 2 && !(/\d/.test(name) && /\p{L}/u.test(name))) return undefined;
  return { platform: "khac", canonical_url: "", name_guess: name, input_url: "", resolved: false, name_only: true };
}

/** Có cần hỏi người dùng tên sản phẩm không (TikTok / Shopee không có tên trong link). */
export function needsName(p: ParsedLink): boolean {
  return p.platform !== "khac" && !p.name_guess;
}
