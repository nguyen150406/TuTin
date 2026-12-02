import * as XLSX from "xlsx";
import { CHANNELS } from "./channels";
import type { AllocChannel } from "./allocation";

// File đưa hạn mức tồn mới lên sàn (TuTin chưa có quyền ghi thẳng vào sàn):
// 1) fillStockTemplate: người bán tải lên CHÍNH file mẫu "cập nhật hàng loạt" tải từ trang quản lý người bán của sàn;
//    TuTin tìm cột SKU và cột tồn kho trong file đó, điền số mới vào đúng dòng, giữ nguyên mọi thứ khác. Không đoán
//    cấu trúc của sàn: chỉ dựa vào tên cột có trong file.
// 2) simpleStockSheet: file đơn giản (SKU, tên, số mới) khi người bán chưa có file mẫu.

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Thứ tự = độ ưu tiên. "sku id" / "product id" của sàn là mã của sàn, không phải mã người bán đặt → xếp sau.
const SKU_SYN = ["sku phan loai", "seller sku", "sku nguoi ban", "ma sku", "sku phan loai hang", "ma phan loai", "sku", "ma san pham", "ma hang"];
const STOCK_SYN = ["so luong ton kho", "ton kho", "kho hang", "so luong kho", "so luong co san", "available stock", "stock", "quantity", "so luong"];
const SKU_AVOID = /\b(id|platform)\b/;
// "Số lượng bán", "số lượng mua tối thiểu"… không phải tồn kho.
const STOCK_AVOID = /\b(ban|da ban|sold|mua|toi thieu|minimum|min|gioi han)\b/;

function score(header: string, syn: string[], avoid?: RegExp): number {
  const h = norm(header);
  if (!h) return -1;
  let best = -1;
  syn.forEach((s, i) => {
    const base = (syn.length - i) * 10;
    if (h === s) best = Math.max(best, base + 5);
    else if (h.startsWith(`${s} `) || h.endsWith(` ${s}`) || h.includes(` ${s} `)) best = Math.max(best, base);
  });
  if (best > 0 && avoid?.test(h)) best -= 200;
  return best;
}

type Found = { sheet: string; headerRow: number; skuCol: number; stockCol: number };

/** Tìm (trong 20 dòng đầu mỗi sheet) dòng tiêu đề có cả cột SKU và cột tồn kho. */
export function findStockColumns(wb: XLSX.WorkBook): Found | null {
  let best: (Found & { s: number }) | null = null;
  for (const sheet of wb.SheetNames) {
    const ws = wb.Sheets[sheet];
    if (!ws?.["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 19); r++) {
      let sku: [number, number] = [-1, -1];
      let stock: [number, number] = [-1, -1];
      for (let c = range.s.c; c <= Math.min(range.e.c, 200); c++) {
        const v = ws[XLSX.utils.encode_cell({ r, c })]?.v;
        if (v == null) continue;
        const a = score(String(v), SKU_SYN, SKU_AVOID);
        const b = score(String(v), STOCK_SYN, STOCK_AVOID);
        if (a > sku[0]) sku = [a, c];
        if (b > stock[0] && c !== sku[1]) stock = [b, c];
      }
      if (sku[0] > 0 && stock[0] > 0 && sku[1] !== stock[1]) {
        const s = sku[0] + stock[0];
        if (!best || s > best.s) best = { sheet, headerRow: r, skuCol: sku[1], stockCol: stock[1], s };
      }
    }
  }
  return best && { sheet: best.sheet, headerRow: best.headerRow, skuCol: best.skuCol, stockCol: best.stockCol };
}

export type FillResult = {
  buffer: Buffer;
  bookType: XLSX.BookType;
  sheet: string;
  header_row: number;
  sku_header: string;
  stock_header: string;
  updated: number;
  unchanged: number;
  /** SKU có trong file nhưng TuTin không có hạn mức (để nguyên). */
  unknown_skus: string[];
  /** SKU TuTin có hạn mức nhưng không thấy trong file. */
  missing_skus: string[];
};

export class StockFileError extends Error {}

/** Điền số tồn mới vào file mẫu của sàn. `stock`: SKU → số cần đặt trên sàn. */
export function fillStockTemplate(file: Buffer, fileName: string, stock: Map<string, number>): FillResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(file, { type: "buffer", cellStyles: true, cellDates: false });
  } catch {
    throw new StockFileError("Không đọc được file – hãy dùng file Excel (.xlsx, .xls) hoặc CSV tải từ trang quản lý người bán.");
  }
  const f = findStockColumns(wb);
  if (!f) throw new StockFileError("Không tìm thấy cột SKU và cột tồn kho trong file. Hãy tải đúng file mẫu cập nhật tồn kho / số lượng hàng loạt của sàn.");
  const ws = wb.Sheets[f.sheet];
  const range = XLSX.utils.decode_range(ws["!ref"]!);
  const head = (c: number) => String(ws[XLSX.utils.encode_cell({ r: f.headerRow, c })]?.v ?? "");
  const keyed = new Map([...stock].map(([k, v]) => [k.trim().toLowerCase(), { sku: k, qty: v }]));
  const seen = new Set<string>();
  const unknown = new Set<string>();
  let updated = 0;
  let unchanged = 0;
  for (let r = f.headerRow + 1; r <= range.e.r; r++) {
    const raw = ws[XLSX.utils.encode_cell({ r, c: f.skuCol })]?.v;
    const sku = String(raw ?? "").trim();
    if (!sku) continue;
    const hit = keyed.get(sku.toLowerCase());
    if (!hit) {
      // Dòng hướng dẫn / ví dụ ngay dưới tiêu đề của file mẫu thường không phải SKU thật: chỉ ghi lại để báo.
      if (unknown.size < 50) unknown.add(sku);
      continue;
    }
    seen.add(hit.sku);
    const addr = XLSX.utils.encode_cell({ r, c: f.stockCol });
    const old = ws[addr]?.v;
    if (Number(old) === hit.qty) unchanged++;
    else updated++;
    ws[addr] = { ...(ws[addr] ?? {}), t: "n", v: hit.qty, w: String(hit.qty) };
    delete (ws[addr] as XLSX.CellObject).f;
  }
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const bookType: XLSX.BookType = ext === "xls" ? "biff8" : ext === "csv" ? "csv" : "xlsx";
  const buffer = XLSX.write(wb, { type: "buffer", bookType, cellStyles: true }) as Buffer;
  return {
    buffer,
    bookType,
    sheet: f.sheet,
    header_row: f.headerRow + 1,
    sku_header: head(f.skuCol),
    stock_header: head(f.stockCol),
    updated,
    unchanged,
    unknown_skus: [...unknown],
    missing_skus: [...stock.keys()].filter((k) => !seen.has(k)),
  };
}

/** File đơn giản: SKU, tên, số tồn cần đặt trên sàn. */
export function simpleStockSheet(channel: AllocChannel, rows: { sku: string; name: string; qty: number }[]): Buffer {
  const grid = [["SKU", "Tên sản phẩm", `Tồn kho trên ${CHANNELS[channel].name} (mới)`], ...rows.map((r) => [r.sku, r.name, r.qty])];
  const ws = XLSX.utils.aoa_to_sheet(grid);
  ws["!cols"] = [{ wch: 22 }, { wch: 60 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, CHANNELS[channel].name.slice(0, 30));
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  biff8: "application/vnd.ms-excel",
  csv: "text/csv; charset=utf-8",
};
export const EXT: Record<string, string> = { xlsx: "xlsx", biff8: "xls", csv: "csv" };
