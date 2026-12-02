import type { inventoryForecast, ShopData } from "./analytics";
import { lineFeesAt, type FeeHistory } from "./fee-versions";

// Vốn nhập hàng: lô hàng dự báo cần nhập có ĐÁNG nhập không (mỗi món còn lãi sau phí sàn và giá vốn?), tiền của shop có
// đủ không, và nếu thiếu thì vay có lợi không: so lãi dự kiến của lô với tiền lãi vay trong thời gian bán hết lô.
// Chỉ gợi ý vay khi lãi lô hàng sau khi trừ lãi vay vẫn dương, và luôn ghi rõ chi phí vay. Không gọi API của MoMo:
// nút chỉ mở trang giới thiệu Vay Nhanh để người bán tự xem điều kiện, lãi suất thật trong hợp đồng.

export const MOMO_VAY_NHANH = {
  name: "Vay Nhanh trên MoMo",
  /** Gói cho chủ cửa hàng từ 14/04/2026: từ 5 triệu, kỳ hạn từ 1 tháng, tất toán bất kỳ lúc nào; bên cho vay VietCredit. */
  min_vnd: 5_000_000,
  lender: "VietCredit (Tín Việt)",
  url: "https://www.momo.vn/tin-tuc/thong-bao/hot-vay-nhanh-nay-da-co-goi-vay-tu-5-trieu-cho-8622",
  note: "MoMo quảng cáo lãi suất từ 1%/tháng; lãi suất thật phụ thuộc hồ sơ — nhập đúng lãi suất trong hợp đồng để tính.",
};
export const DEFAULT_RATE_MONTHLY_PCT = 2;

const DAY = 86_400_000;
const counts = (s: string) => s === "hoan_thanh" || s === "dang_xu_ly";
const URGENT = new Set(["het_hang", "sap_het", "can_nhap"]);

type Forecast = ReturnType<typeof inventoryForecast>;

/** Thực nhận trung bình mỗi món (tiền hàng − phí sàn) của từng SKU trong 28 ngày gần nhất, gộp mọi kênh. */
export function unitNet(d: ShopData, history?: FeeHistory) {
  const m = new Map<string, { net: number; units: number }>();
  const from = d.now.getTime() - 28 * DAY;
  for (const l of d.lines) {
    if (!counts(l.status) || l.placed_at.getTime() < from || l.placed_at.getTime() > d.now.getTime()) continue;
    const f = lineFeesAt(l, history, d.fees[l.channel]);
    const e = m.get(l.sku) ?? { net: 0, units: 0 };
    e.net += l.gross_vnd - f.total;
    e.units += l.quantity;
    m.set(l.sku, e);
  }
  return new Map([...m.entries()].filter(([, e]) => e.units > 0).map(([k, e]) => [k, Math.round(e.net / e.units)]));
}

export function restockFunding(d: ShopData, forecast: Forecast, opts: { cash_vnd?: number | null; rate_monthly_pct?: number; history?: FeeHistory } = {}) {
  const rate = opts.rate_monthly_pct ?? DEFAULT_RATE_MONTHLY_PCT;
  const net = unitNet(d, opts.history ?? d.feeHistory);
  const items = forecast.items
    .filter((i) => URGENT.has(i.status) && i.reorder_qty > 0 && i.cost_vnd != null)
    .map((i) => {
      const perUnitNet = net.get(i.sku) ?? null;
      const perUnitProfit = perUnitNet != null ? perUnitNet - i.cost_vnd! : null;
      const sellDays = i.velocity_per_day > 0 ? Math.ceil(i.reorder_qty / i.velocity_per_day) : null;
      // Vay theo tháng, tất toán khi bán hết lô; tối thiểu 1 tháng. Lô bán lâu hơn 4 tháng: không nên vay.
      const months = sellDays != null ? Math.max(1, Math.ceil(sellDays / 30)) : null;
      const batchProfit = perUnitProfit != null ? perUnitProfit * i.reorder_qty : null;
      const interest = months != null ? Math.round((i.reorder_cost_vnd! * rate * months) / 100) : null;
      const afterInterest = batchProfit != null && interest != null ? batchProfit - interest : null;
      let verdict: "nen_nhap" | "nhap_bang_von_san_co" | "khong_nen_nhap" | "chua_du_du_lieu";
      let reason: string;
      if (perUnitProfit == null) {
        verdict = "chua_du_du_lieu";
        reason = "Chưa có đơn trong 28 ngày để tính thực nhận mỗi món.";
      } else if (perUnitProfit <= 0) {
        verdict = "khong_nen_nhap";
        reason = `Mỗi món đang lỗ ${Math.abs(perUnitProfit).toLocaleString("vi-VN")}đ sau phí sàn và giá vốn — xem lại giá bán trước khi nhập thêm.`;
      } else if (months != null && months > 4) {
        verdict = "nhap_bang_von_san_co";
        reason = `Bán hết lô mất khoảng ${sellDays} ngày — quá lâu để vay; nên nhập ít hơn bằng vốn sẵn có.`;
      } else if (afterInterest != null && afterInterest > 0) {
        verdict = "nen_nhap";
        reason = `Lô ${i.reorder_qty} món lãi dự kiến ${batchProfit!.toLocaleString("vi-VN")}đ; nếu vay ${months} tháng mất ${interest!.toLocaleString("vi-VN")}đ tiền lãi → còn ${afterInterest.toLocaleString("vi-VN")}đ.`;
      } else {
        verdict = "nhap_bang_von_san_co";
        reason = "Tiền lãi vay ăn gần hết lãi của lô hàng — chỉ nên nhập bằng vốn sẵn có.";
      }
      return {
        sku: i.sku,
        name: i.name,
        status: i.status,
        status_label: i.status_label,
        reorder_qty: i.reorder_qty,
        reorder_cost_vnd: i.reorder_cost_vnd!,
        unit_net_vnd: perUnitNet,
        unit_profit_vnd: perUnitProfit,
        batch_profit_vnd: batchProfit,
        sell_days: sellDays,
        loan_months: months,
        loan_interest_vnd: interest,
        profit_after_interest_vnd: afterInterest,
        /** Lãi lô hàng / vốn bỏ ra (%), để ưu tiên lô nào trước khi vốn có hạn. */
        roi_pct: batchProfit != null && i.reorder_cost_vnd ? Math.round((batchProfit / i.reorder_cost_vnd!) * 1000) / 10 : null,
        verdict,
        reason,
      };
    })
    .sort((a, b) => (b.roi_pct ?? -Infinity) - (a.roi_pct ?? -Infinity));

  // Kế hoạch: lô đáng nhập xếp theo lãi trên vốn; dùng tiền sẵn có trước, phần thiếu mới tính đến vay.
  const worth = items.filter((i) => i.verdict === "nen_nhap" || i.verdict === "nhap_bang_von_san_co");
  const need = worth.reduce((s, i) => s + i.reorder_cost_vnd, 0);
  const cash = opts.cash_vnd ?? null;
  let left = cash ?? 0;
  const self: string[] = [];
  const loan: typeof items = [];
  for (const i of worth) {
    if (cash != null && left >= i.reorder_cost_vnd) {
      left -= i.reorder_cost_vnd;
      self.push(i.sku);
    } else if (i.verdict === "nen_nhap") loan.push(i);
  }
  const shortfall = cash == null ? null : Math.max(0, need - cash);
  const loanCost = loan.reduce((s, i) => s + i.reorder_cost_vnd, 0);
  // Tiền còn dư sau các lô tự nhập được dùng nốt cho lô vay; phần thiếu mới vay (tối thiểu theo gói).
  const loanAmount = cash == null ? 0 : Math.max(0, loanCost - left);
  const borrowed = loanAmount > 0 ? Math.max(loanAmount, MOMO_VAY_NHANH.min_vnd) : 0;
  const months = loanCost ? loan.reduce((s, i) => s + i.reorder_cost_vnd * (i.loan_months ?? 1), 0) / loanCost : 1;
  const loanInterest = Math.round((borrowed * rate * months) / 100);
  const loanProfit = loan.reduce((s, i) => s + (i.batch_profit_vnd ?? 0), 0) - loanInterest;
  const suggestLoan = cash != null && loanAmount > 0 && loanProfit > 0;
  let summary: string;
  if (!items.length) summary = "Chưa có sản phẩm nào cần nhập gấp.";
  else if (cash == null) summary = `Cần ${need.toLocaleString("vi-VN")}đ để nhập các lô đáng nhập. Nhập số tiền shop đang có để biết có thiếu vốn không.`;
  else if (!shortfall) summary = `Vốn sẵn có đủ nhập các lô đáng nhập (${need.toLocaleString("vi-VN")}đ) — không cần vay.`;
  else if (suggestLoan)
    summary = `Thiếu ${shortfall.toLocaleString("vi-VN")}đ. Nếu vay ${borrowed.toLocaleString("vi-VN")}đ ở ${rate}%/tháng, tiền lãi khoảng ${loanInterest.toLocaleString("vi-VN")}đ, các lô vay nhập vẫn lãi khoảng ${loanProfit.toLocaleString("vi-VN")}đ.`;
  else summary = `Thiếu ${shortfall.toLocaleString("vi-VN")}đ nhưng vay không có lợi ở lãi suất ${rate}%/tháng — ưu tiên nhập các lô lãi cao bằng vốn sẵn có.`;
  return {
    rate_monthly_pct: rate,
    cash_vnd: cash,
    items,
    plan: {
      need_vnd: need,
      shortfall_vnd: shortfall,
      self_funded: self,
      loan_funded: loan.map((i) => i.sku),
      loan_amount_vnd: loanAmount,
      /** Số thực vay (khoản thiếu nhỏ hơn mức tối thiểu của gói thì phải vay mức tối thiểu). */
      borrow_vnd: borrowed,
      below_min: loanAmount > 0 && loanAmount < MOMO_VAY_NHANH.min_vnd,
      loan_interest_vnd: loanInterest,
      loan_profit_after_interest_vnd: loanProfit,
      suggest_loan: suggestLoan,
    },
    summary,
    momo: MOMO_VAY_NHANH,
    disclaimer: "Gợi ý tham khảo dựa trên tốc độ bán và lãi 28 ngày gần nhất; không phải lời khuyên tài chính. Chỉ vay khi chắc bán được hàng và đọc kỹ hợp đồng.",
  };
}
