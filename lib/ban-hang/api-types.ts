// Kiểu dữ liệu các API /api/ban-hang/* trả về, dùng ở giao diện (chỉ `import type`, không kéo code máy chủ vào trình duyệt).
// Lấy thẳng từ kiểu trả về của hàm máy chủ; Date đổi thành chuỗi như khi đi qua JSON.
import type { ban_hang_channel_fees, ban_hang_imports, ban_hang_listings } from "@/lib/db/schema";
import type { inventoryForecast, overview, productPerformance } from "./analytics";
import type { AllocPlan } from "./allocation";
import type { Account } from "./auth";
import type { productCatalog } from "./catalog";
import type { Card } from "./ai/tools";
import type { ListingDraft } from "./listing";
import type { MomoPaymentView } from "./momo-qr";
import type { Issue } from "./listing-rules";
import type { explainRecon, ReconResult } from "./reconcile";
import type { compareSources, supplierStats } from "./sourcing";
import type { AllocRun } from "./stock-alloc";
import type { Script } from "./video";
import type { listDocs, stockCard } from "./warehouse";

export type Jsonify<T> = T extends Date ? string : T extends (infer U)[] ? Jsonify<U>[] : T extends object ? { [K in keyof T]: Jsonify<T[K]> } : T;

export type OverviewData = Jsonify<ReturnType<typeof overview>>;
/** sku → link ảnh nhỏ của sản phẩm (chỉ SKU có ảnh). */
export type ImageMap = Record<string, string>;
export type ProductsRes = Jsonify<ReturnType<typeof productPerformance>> & { images: ImageMap };
export type ProductItem = ProductsRes["items"][number];
export type InventoryRes = Jsonify<ReturnType<typeof inventoryForecast>> & { images: ImageMap };
export type InventoryItem = InventoryRes["items"][number];
export type CatalogRes = Jsonify<Awaited<ReturnType<typeof productCatalog>>>;
export type CatalogItem = CatalogRes["items"][number];
export type ImportRow = Jsonify<typeof ban_hang_imports.$inferSelect>;
export type FeeRow = Jsonify<typeof ban_hang_channel_fees.$inferSelect>;

export type OverviewRes = {
  account: Jsonify<Account>;
  has_data: boolean;
  overview: OverviewData;
  inventory: { items: InventoryItem[]; totals: InventoryRes["totals"] };
  top_products: ProductItem[];
  last_import: ImportRow | null;
  images: ImageMap;
};
export type ImportsRes = { imports: ImportRow[]; fees: FeeRow[] };

export type ListingRow = Omit<Jsonify<typeof ban_hang_listings.$inferSelect>, "draft"> & { draft: ListingDraft };
export type ListingsRes = { items: ListingRow[] };

export type ReconRun = Jsonify<ReconResult> & { ai: Awaited<ReturnType<typeof explainRecon>> };
export type ReconRes = ReconRun | { empty: true };

export type ChatCard = Jsonify<Card>;
export type VideoScriptRes = { script: Script; mode: string; issues: Issue[] };

// Chia tồn kho giữa các sàn + thu tiền MoMo.
export type AllocPlanRes = Jsonify<AllocPlan>;
export type AllocRunRow = Jsonify<AllocRun>;
export type AllocRes = { plan: AllocPlanRes; runs: AllocRunRow[] };
export type MomoPaymentRow = Jsonify<MomoPaymentView>;
export type MomoListRes = { configured: boolean; env: "sandbox" | "production" | null; min_vnd: number; max_vnd: number; items: MomoPaymentRow[] };

export type StockDoc = Jsonify<Awaited<ReturnType<typeof listDocs>>[number]>;
export type KhoRes = { docs: StockDoc[]; products: { sku: string; name: string; stock: number; cost_vnd: number | null; quote_vnd: number | null }[]; suppliers: { id: string; name: string }[] };
export type StockCardRes = Jsonify<Awaited<ReturnType<typeof stockCard>>>;
export type SourcingCompare = Jsonify<ReturnType<typeof compareSources>>;
export type SourcingProduct = SourcingCompare["products"][number];
export type SupplierStat = Jsonify<ReturnType<typeof supplierStats>[number]>;
export type SupplierQuote = { supplier_id: string; sku: string; name: string; unit_cost_vnd: number; ship_per_unit_vnd: number; moq: number; lead_days: number; defect_pct: number; note: string | null; quoted_at: string };
export type NguonHangRes = { suppliers: SupplierStat[]; quotes: SupplierQuote[]; compare: SourcingCompare };
export type { DataHealth, GapProduct } from "./data-health";
