import { connection } from "next/server";
import { bhError, noStore, requireAccount } from "@/lib/ban-hang/http";
import { loadInsightData } from "@/lib/ban-hang/insights";
import { TAX_DEFAULTS, taxEstimate } from "@/lib/ban-hang/tax";

const num = (v: string | null, d: number, lo: number, hi: number) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

// GET /api/ban-hang/thue?threshold=1000000000&vat=1&pit=0.5 → doanh thu từ đầu năm mọi kênh so với ngưỡng, ước tính thuế (tham khảo).
export async function GET(req: Request) {
  await connection();
  try {
    const { db, account } = await requireAccount();
    const q = new URL(req.url).searchParams;
    const { data } = await loadInsightData(db, account.id, { ytd: true });
    return Response.json(
      taxEstimate(data.lines, data.now, {
        threshold_vnd: num(q.get("threshold"), TAX_DEFAULTS.threshold_vnd, 0, 100_000_000_000),
        vat_pct: num(q.get("vat"), TAX_DEFAULTS.vat_pct, 0, 10),
        pit_pct: num(q.get("pit"), TAX_DEFAULTS.pit_pct, 0, 10),
      }),
      { headers: noStore },
    );
  } catch (e) {
    return bhError(e, "tax");
  }
}
