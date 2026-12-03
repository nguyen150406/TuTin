import { and, eq, gte } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { ban_hang_payouts } from "@/lib/db/schema";
import { AiError, type AiProvider } from "./ai/gemini";
import { vnDayStart, type Line, type ShopData } from "./analytics";
import { CHANNELS, isChannel, type Channel, type FeeSchedule } from "./channels";
import { scheduleAt } from "./fee-versions";

// Đối soát tiền sàn trả (file quyết toán) với đơn hàng và biểu phí. Code làm TOÀN BỘ việc khớp đơn và tính tiền
// (tất định, kiểm lại được); AI chỉ tóm tắt và soạn thư khiếu nại từ kết quả đã tính, không tự tính.
// Chưa khai biểu phí cho một sàn → lấy mức phí phổ biến nhất (trung vị) trong chính file quyết toán làm chuẩn
// và đánh dấu đơn bị thu cao bất thường (ghi rõ "suy từ file").

const DAY = 86_400_000;
export const PAYOUT_LAG_DAYS = 7;

export type Payout = {
  channel: Channel;
  import_id: string;
  line_no: number;
  order_code: string;
  paid_at: Date | null;
  status_text: string;
  gross_vnd: number;
  commission_vnd: number;
  payment_fee_vnd: number;
  service_fee_vnd: number;
  shipping_fee_vnd: number;
  adjustment_vnd: number;
  net_vnd: number;
};

export const ISSUE_TYPES = {
  MISSING_PAYOUT: "Đơn đã hoàn thành nhưng chưa được trả tiền",
  COMMISSION_OVERCHARGE: "Thu hoa hồng cao hơn biểu phí",
  PAYMENT_FEE_OVERCHARGE: "Thu phí thanh toán cao hơn biểu phí",
  SERVICE_FEE_OVERCHARGE: "Thu phí dịch vụ cao hơn biểu phí",
  SHIPPING_FEE_WRONG: "Trừ phí vận chuyển khi shop không tham gia",
  GROSS_MISMATCH: "Tiền hàng sàn ghi khác đơn hàng",
  REFUND_FEE: "Đơn hủy / trả hàng vẫn bị thu phí",
  NET_MATH: "Thực nhận sai so với chính số liệu của sàn",
  DUPLICATE: "Một đơn xuất hiện nhiều lần",
  NOT_IN_LEDGER: "Đơn không có trong dữ liệu đơn hàng của shop",
} as const;
export type IssueType = keyof typeof ISSUE_TYPES;
export type ReconIssue = { channel: Channel; channel_name: string; type: IssueType; title: string; severity: "HIGH" | "MEDIUM" | "LOW"; order_code: string; line_no: number | null; amount_vnd: number; explanation: string };

const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
const pctS = (a: number, b: number) => (b ? `${(Math.round((a / b) * 1000) / 10).toLocaleString("vi-VN")}%` : "—");
const normId = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
const tol = (gross: number) => Math.max(1000, Math.round(Math.abs(gross) * 0.003));
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const looksRefund = (t: string) =>
  /(hoan tien|hoan hang|tra hang|huy|refund|return|cancel)/.test(
    t
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase(),
  );

/** Biểu phí dùng để đối chiếu: phần người bán khai; phần trống suy từ trung vị trong file quyết toán của sàn đó. */
export function effectiveSchedule(declared: FeeSchedule | undefined, lines: Payout[]) {
  const ok = lines.filter((l) => l.gross_vnd > 0 && !looksRefund(l.status_text));
  const rate = (k: "commission_vnd" | "payment_fee_vnd" | "service_fee_vnd") => {
    const m = median(ok.map((l) => l[k] / l.gross_vnd));
    return m == null ? null : Math.round(m * 10000) / 10000;
  };
  const inferred: string[] = [];
  const pick = (v: number | null | undefined, k: "commission_vnd" | "payment_fee_vnd" | "service_fee_vnd", label: string) => {
    if (v != null) return v;
    const r = rate(k);
    if (r != null && r > 0) inferred.push(label);
    return r ?? 0;
  };
  const s: FeeSchedule = {
    commission_pct: pick(declared?.commission_pct, "commission_vnd", "hoa hồng"),
    payment_pct: pick(declared?.payment_pct, "payment_fee_vnd", "phí thanh toán"),
    payment_fixed_vnd: declared?.payment_fixed_vnd ?? 0,
    service_pct: pick(declared?.service_pct, "service_fee_vnd", "phí dịch vụ"),
    service_cap_vnd: declared?.service_cap_vnd ?? (declared ? 0 : Math.max(0, ...ok.map((l) => l.service_fee_vnd))),
    seller_pays_shipping: declared?.seller_pays_shipping ?? false,
  };
  const pctText = (x: number | null) => `${(Math.round((x ?? 0) * 1000) / 10).toLocaleString("vi-VN")}%`;
  const note = `Hoa hồng ${pctText(s.commission_pct)}, phí thanh toán ${pctText(s.payment_pct)}${s.payment_fixed_vnd ? ` + ${vnd(s.payment_fixed_vnd)}/đơn` : ""}${s.service_pct ? `, phí dịch vụ ${pctText(s.service_pct)}${s.service_cap_vnd ? ` (tối đa ${vnd(s.service_cap_vnd)})` : ""}` : ""}${s.seller_pays_shipping ? "" : "; shop không chịu phí ship"}.`;
  return { schedule: s, source: !declared ? "suy_tu_file" : inferred.length ? "khai_mot_phan" : "khai", inferred, note };
}

function expected(s: FeeSchedule, gross: number) {
  const commission = Math.round(gross * (s.commission_pct ?? 0));
  const payment = Math.round(gross * (s.payment_pct ?? 0) + (s.payment_fixed_vnd ?? 0));
  const service = s.service_pct ? Math.min(s.service_cap_vnd || Infinity, Math.round(gross * s.service_pct)) : 0;
  return { commission, payment, service, net: gross - commission - payment - service };
}

type Order = { code: string; placed_at: Date; status: "hoan_thanh" | "huy" | "tra_hang" | "dang_xu_ly"; gross: number };
function ordersOf(lines: Line[], ch: Channel): Map<string, Order> {
  const m = new Map<string, { code: string; placed_at: Date; statuses: Set<string>; gross: number }>();
  for (const l of lines) {
    if (l.channel !== ch) continue;
    const k = normId(l.order_code);
    if (!m.has(k)) m.set(k, { code: l.order_code, placed_at: l.placed_at, statuses: new Set(), gross: 0 });
    const o = m.get(k)!;
    o.statuses.add(l.status);
    if (l.status === "hoan_thanh") o.gross += l.gross_vnd;
  }
  const out = new Map<string, Order>();
  for (const [k, o] of m) {
    const st = o.statuses.has("hoan_thanh") ? "hoan_thanh" : o.statuses.has("dang_xu_ly") ? "dang_xu_ly" : o.statuses.has("tra_hang") ? "tra_hang" : "huy";
    out.set(k, { code: o.code, placed_at: o.placed_at, status: st, gross: o.gross });
  }
  return out;
}

export type ReconResult = ReturnType<typeof reconcile>;

/** Đối soát thuần (không đọc DB): đơn đặt trong [from, to], dòng quyết toán của các đơn đó hoặc trả trong kỳ. */
export function reconcile(data: ShopData, payouts: Payout[], period: { from: Date; to: Date }) {
  const from = period.from.getTime();
  const to = period.to.getTime();
  const due = data.now.getTime() - PAYOUT_LAG_DAYS * DAY;
  const channels = [...new Set(payouts.map((p) => p.channel))];
  const issues: ReconIssue[] = [];
  const summaries = [];
  for (const ch of channels) {
    const lines = payouts.filter((p) => p.channel === ch);
    // Biểu phí theo NGÀY ĐẶT của từng đơn (mốc đổi phí người bán khai); không có mốc thì dùng mức gốc.
    const effBy = new Map<FeeSchedule | undefined, ReturnType<typeof effectiveSchedule>>();
    const effAt = (at: Date) => {
      const declared = scheduleAt(data.feeHistory?.[ch], at) ?? data.fees[ch];
      let e = effBy.get(declared);
      if (!e) effBy.set(declared, (e = effectiveSchedule(declared, lines)));
      return e;
    };
    const eff = effAt(period.to);
    const orders = ordersOf(data.lines, ch);
    const inPeriod = [...orders.values()].filter((o) => o.placed_at.getTime() >= from && o.placed_at.getTime() <= to);
    const periodIds = new Set(inPeriod.map((o) => normId(o.code)));
    const relevant = lines.filter((p) => periodIds.has(normId(p.order_code)) || (p.paid_at && p.paid_at.getTime() >= from && p.paid_at.getTime() <= to + 30 * DAY && !orders.has(normId(p.order_code))));
    const name = CHANNELS[ch].name;
    const add = (type: IssueType, p: { order_code: string; line_no: number | null }, amount: number, explanation: string) => {
      const severity = (["MISSING_PAYOUT", "REFUND_FEE"] as IssueType[]).includes(type) || amount >= 100_000 ? "HIGH" : type === "NOT_IN_LEDGER" || type === "DUPLICATE" || amount >= 10_000 ? "MEDIUM" : "LOW";
      issues.push({ channel: ch, channel_name: name, type, title: ISSUE_TYPES[type], severity, order_code: p.order_code, line_no: p.line_no, amount_vnd: Math.round(amount), explanation });
    };
    const seen = new Map<string, Payout>();
    let matched = 0;
    for (const p of relevant) {
      const id = normId(p.order_code);
      if (seen.has(id)) {
        const first = seen.get(id)!;
        add("DUPLICATE", p, -p.net_vnd, `Đơn ${p.order_code} xuất hiện lần nữa (dòng ${p.line_no}, lần đầu ở dòng ${first.line_no}) với ${vnd(p.net_vnd)}. Nếu sàn trả hai lần, khoản này có thể bị thu hồi; nếu là trừ phí hai lần thì shop đang bị thiệt – cần hỏi sàn.`);
        continue;
      }
      seen.set(id, p);
      const o = orders.get(id);
      if (!o) {
        add("NOT_IN_LEDGER", p, 0, `Đơn ${p.order_code} (${vnd(p.net_vnd)}) có trong file quyết toán của ${name} nhưng không có trong dữ liệu đơn hàng đã nhập – có thể chưa nhập file đơn của kỳ đó, hoặc sàn ghi nhầm.`);
        continue;
      }
      matched++;
      const fees = p.commission_vnd + p.payment_fee_vnd + p.service_fee_vnd + p.shipping_fee_vnd;
      if (o.status === "huy" || o.status === "tra_hang") {
        if (fees > 1000 && p.net_vnd < 0) add("REFUND_FEE", p, -p.net_vnd, `Đơn ${p.order_code} đã ${o.status === "huy" ? "hủy" : "trả hàng / hoàn tiền"} nhưng sàn vẫn trừ ${vnd(fees)} phí (thực nhận ${vnd(p.net_vnd)}). Đơn hủy / hoàn thường không bị thu phí → đề nghị hoàn ${vnd(-p.net_vnd)}.`);
        else if (fees > 1000) add("REFUND_FEE", p, fees, `Đơn ${p.order_code} đã ${o.status === "huy" ? "hủy" : "trả hàng"} nhưng vẫn bị trừ ${vnd(fees)} phí.`);
        continue;
      }
      if (Math.abs(p.gross_vnd - o.gross) > tol(o.gross)) add("GROSS_MISMATCH", p, o.gross - p.gross_vnd, `Đơn ${p.order_code}: đơn hàng ghi tiền hàng ${vnd(o.gross)} nhưng sàn chỉ tính ${vnd(p.gross_vnd)} (chênh ${vnd(o.gross - p.gross_vnd)}). Thường do voucher của sàn bị tính vào tiền của shop, hoặc giá bị đổi sau khi đặt.`);
      const ef = effAt(o.placed_at);
      const e = expected(ef.schedule, p.gross_vnd);
      const fee = (type: IssueType, actual: number, exp: number, label: string) => {
        const d = actual - exp;
        if (d > tol(p.gross_vnd)) add(type, p, d, `Đơn ${p.order_code}: ${label} bị thu ${vnd(actual)} (${pctS(actual, p.gross_vnd)} tiền hàng) trong khi biểu phí${ef.source === "suy_tu_file" ? " (mức phổ biến trong file)" : ""} là ${vnd(exp)} → thu dư ${vnd(d)}.`);
      };
      fee("COMMISSION_OVERCHARGE", p.commission_vnd, e.commission, "hoa hồng");
      fee("PAYMENT_FEE_OVERCHARGE", p.payment_fee_vnd, e.payment, "phí thanh toán");
      fee("SERVICE_FEE_OVERCHARGE", p.service_fee_vnd, e.service, "phí dịch vụ");
      if (!ef.schedule.seller_pays_shipping && p.shipping_fee_vnd > 1000) add("SHIPPING_FEE_WRONG", p, p.shipping_fee_vnd, `Đơn ${p.order_code} bị trừ ${vnd(p.shipping_fee_vnd)} phí vận chuyển dù shop không đăng ký chương trình người bán trả phí ship trên ${name}.`);
      const computed = p.gross_vnd + p.adjustment_vnd - fees;
      if (computed - p.net_vnd > 1000) add("NET_MATH", p, computed - p.net_vnd, `Đơn ${p.order_code}: theo chính các cột trong file, thực nhận phải là ${vnd(computed)} (tiền hàng − phí ± điều chỉnh) nhưng sàn ghi ${vnd(p.net_vnd)} → thiếu ${vnd(computed - p.net_vnd)} không rõ lý do.`);
    }
    for (const o of inPeriod) {
      if (o.status !== "hoan_thanh" || o.placed_at.getTime() > due || seen.has(normId(o.code))) continue;
      const owed = expected(effAt(o.placed_at).schedule, o.gross).net;
      add("MISSING_PAYOUT", { order_code: o.code, line_no: null }, owed, `Đơn ${o.code} (đặt ${o.placed_at.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}, tiền hàng ${vnd(o.gross)}) đã hoàn thành hơn ${PAYOUT_LAG_DAYS} ngày nhưng không có trong file quyết toán nào → sàn còn nợ khoảng ${vnd(owed)} (sau phí).`);
    }
    const mine = issues.filter((i) => i.channel === ch);
    const completed = inPeriod.filter((o) => o.status === "hoan_thanh" && o.placed_at.getTime() <= due);
    const byType: Partial<Record<IssueType, number>> = {};
    mine.forEach((i) => (byType[i.type] = (byType[i.type] ?? 0) + 1));
    summaries.push({
      channel: ch,
      name,
      schedule_note: effBy.size > 1 ? `${eff.note} Trong kỳ có mốc đổi phí: mỗi đơn đối chiếu theo phí của ngày đặt.` : eff.note,
      schedule_source: eff.source,
      orders_in_period: inPeriod.length,
      completed_due: completed.length,
      payout_lines: relevant.length,
      matched,
      expected_net_vnd: completed.reduce((sum, o) => sum + expected(effAt(o.placed_at).schedule, o.gross).net, 0),
      actual_net_vnd: relevant.reduce((sum, p) => sum + p.net_vnd, 0),
      owed_vnd: mine.filter((i) => i.amount_vnd > 0).reduce((sum, i) => sum + i.amount_vnd, 0),
      overpaid_vnd: -mine.filter((i) => i.amount_vnd < 0).reduce((sum, i) => sum + i.amount_vnd, 0),
      issue_count: mine.length,
      by_type: byType,
    });
  }
  const sev = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  issues.sort((a, b) => sev[a.severity] - sev[b.severity] || b.amount_vnd - a.amount_vnd);
  summaries.sort((a, b) => b.owed_vnd - a.owed_vnd);
  const label = `${period.from.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}–${period.to.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`;
  return {
    period: { from: period.from, to: period.to, label },
    total: { owed_vnd: summaries.reduce((s2, c) => s2 + c.owed_vnd, 0), overpaid_vnd: summaries.reduce((s2, c) => s2 + c.overpaid_vnd, 0), issue_count: issues.length, payout_lines: summaries.reduce((s2, c) => s2 + c.payout_lines, 0) },
    channels: summaries,
    issues,
  };
}

/** Kỳ mặc định: đơn đặt từ 45 ngày trước đến hết ngày thứ 9 trước hôm nay (đã quá hạn sàn trả tiền). */
export function defaultPeriod(now = new Date()) {
  const today = vnDayStart(now.getTime());
  return { from: new Date(today - 45 * DAY), to: new Date(today - 8 * DAY - 1) };
}

export async function loadPayouts(db: Db, accountId: string, since: Date): Promise<Payout[]> {
  const rows = await db.select().from(ban_hang_payouts).where(and(eq(ban_hang_payouts.account_id, accountId), gte(ban_hang_payouts.line_no, 0)));
  return rows
    .filter((r) => isChannel(r.channel) && (!r.paid_at || r.paid_at.getTime() >= since.getTime() - 60 * DAY))
    .map((r) => ({ ...r, channel: r.channel as Channel }))
    .sort((a, b) => a.import_id.localeCompare(b.import_id) || a.line_no - b.line_no);
}

// ---------------------------------------------------------------- AI: tóm tắt + thư khiếu nại
const EXPLAIN_SCHEMA = {
  type: "object",
  properties: { summary: { type: "string" }, disputes: { type: "array", items: { type: "object", properties: { channel: { type: "string" }, subject: { type: "string" }, body: { type: "string" } }, required: ["channel", "subject", "body"] } } },
  required: ["summary", "disputes"],
};
const EXPLAIN_SYSTEM = `Bạn là trợ lý kế toán cho chủ shop bán trên nhiều sàn TMĐT. Bạn nhận KẾT QUẢ ĐỐI SOÁT đã được máy chủ tính sẵn.
- summary: 5–8 câu tiếng Việt dễ hiểu: tổng các sàn còn nợ bao nhiêu, sàn nào lệch nhiều nhất, các loại lỗi chính và nguyên nhân thường gặp, việc nên làm trước. Markdown nhẹ (in đậm, gạch đầu dòng). Nếu biểu phí "suy từ file", nhắc chủ shop khai biểu phí theo hợp đồng để kết quả chính xác hơn.
- disputes: với MỖI sàn có số tiền cần đòi > 0 (channel = mã sàn được cung cấp), soạn thư khiếu nại lịch sự, ngắn gọn gửi bộ phận hỗ trợ người bán của sàn: tiêu đề + nội dung liệt kê mã đơn, loại lỗi, số tiền đề nghị hoàn, căn cứ. Không đe dọa, không bịa.
- CHỈ dùng số liệu được cung cấp; không tự tính lại, không thêm mã đơn. Viết tiền dạng 1.234.000đ.`;

export function templateExplain(r: ReconResult, shop: string) {
  const lines = [`**Các sàn còn nợ shop khoảng ${vnd(r.total.owed_vnd)}** qua ${r.total.issue_count} khoản lệch (đơn đặt ${r.period.label}).`];
  for (const c of r.channels) lines.push(`- **${c.name}**: cần đòi ${vnd(c.owed_vnd)} · ${Object.entries(c.by_type).map(([t, n]) => `${ISSUE_TYPES[t as IssueType].toLowerCase()}: ${n}`).join("; ") || "không lệch"}${c.schedule_source === "suy_tu_file" ? " (biểu phí suy từ file)" : ""}.`);
  lines.push("", "Ưu tiên: đòi đơn chưa được trả và đơn hủy/trả hàng bị thu phí trước (số tiền lớn, căn cứ rõ), sau đó khiếu nại phí thu dư kèm biểu phí.");
  const disputes = r.channels
    .filter((c) => c.owed_vnd > 0)
    .map((c) => {
      const mine = r.issues.filter((i) => i.channel === c.channel && i.amount_vnd > 0);
      return {
        channel: c.channel,
        subject: `[Đối soát] Đề nghị kiểm tra và hoàn ${vnd(c.owed_vnd)} – đơn đặt ${r.period.label}`,
        body: [`Kính gửi Bộ phận hỗ trợ người bán ${c.name},`, "", `Shop ${shop} đã đối soát file quyết toán với dữ liệu đơn hàng và biểu phí đang áp dụng (${c.schedule_note}) và thấy các khoản sau:`, "", ...mine.slice(0, 30).map((i, k) => `${k + 1}. Đơn ${i.order_code} – ${i.title}: đề nghị hoàn ${vnd(i.amount_vnd)}.`), "", `Tổng đề nghị hoàn: ${vnd(c.owed_vnd)}.`, "Mong bộ phận hỗ trợ kiểm tra và phản hồi giúp shop. Xin cảm ơn!"].join("\n"),
      };
    });
  return { mode: "tu_dong" as const, summary: lines.join("\n"), disputes };
}

export async function explainRecon(r: ReconResult, shop: string, ai: AiProvider) {
  const fb = templateExplain(r, shop);
  if (!ai.configured || !r.issues.length) return fb;
  try {
    const payload = {
      shop,
      period: r.period.label,
      total: r.total,
      channels: r.channels.map((c) => ({ channel: c.channel, name: c.name, schedule: c.schedule_note, schedule_source: c.schedule_source, expected_net_vnd: c.expected_net_vnd, actual_net_vnd: c.actual_net_vnd, owed_vnd: c.owed_vnd, by_type: c.by_type })),
      issues: r.issues.slice(0, 40).map((i) => ({ channel: i.channel, type: i.title, order_code: i.order_code, amount_vnd: i.amount_vnd, explanation: i.explanation })),
    };
    const res = await ai.generate({ system: EXPLAIN_SYSTEM, json: EXPLAIN_SCHEMA, maxOutputTokens: 4000, contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }] });
    const j = JSON.parse(res.text) as { summary: string; disputes: { channel: string; subject: string; body: string }[] };
    const valid = new Set(r.channels.map((c) => c.channel as string));
    const disputes = (j.disputes ?? []).filter((d) => valid.has(d.channel));
    return { mode: "ai" as const, summary: j.summary, disputes: disputes.length ? disputes : fb.disputes };
  } catch (e) {
    if (!(e instanceof AiError) && !(e instanceof SyntaxError)) throw e;
    return { ...fb, fallback_reason: e instanceof AiError ? e.code : "json" };
  }
}
