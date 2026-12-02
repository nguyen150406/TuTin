// Trust & Safety tools — READ-ONLY views over fraud cases for the admin agent. Only callable when ctx.role === 'admin'.
// The agent can look things up and recommend actions; it can never pause a shop, hold money or restrict a buyer.
import { z } from 'zod';
import { FraudCase, FraudScan, Seller, User } from '../models/index.js';
import { DETECTORS } from '../services/fraud-detect.js';
import { S, str, ToolError } from './tool-utils.js';

const needAdmin = (ctx) => { if (ctx.role !== 'admin') throw new ToolError('FORBIDDEN', 'Chỉ quản trị viên mới xem được dữ liệu an toàn sàn.'); };
const trace = (ctx, label) => { (ctx.traceLabels ||= []).push(label); };
export const compactCase = (c) => ({
  case_code: c.code, detector: c.detector, problem: DETECTORS[c.detector]?.label, harm: DETECTORS[c.detector]?.harm, severity: c.severity, risk_index: c.score,
  entity: c.entityLabel, entity_type: c.entityType, status: c.status, still_detected: c.stillDetected, summary: c.summary,
  impact_vnd: { lost_platform_fee: c.impact?.revenueLossVnd || 0, refund_exposure: c.impact?.refundExposureVnd || 0, fake_gmv: c.impact?.fakeGmvVnd || 0 }, impact_note: c.impact?.note,
  recommended_actions: c.recommendedActions, first_seen: c.firstSeenAt, escalated_at: c.escalatedAt,
});
const latestScan = (ctx) => (ctx.scanId ? FraudScan.findById(ctx.scanId).lean() : FraudScan.findOne().sort({ startedAt: -1 }).lean());

export const TRUST_TOOLS = {
  trust_scan_overview: {
    description: 'Kết quả lượt quét an toàn sàn gần nhất: thống kê, các ca MỚI và ca NẶNG THÊM trong lượt này, các ca đang mở nghiêm trọng nhất (xếp theo mức độ rồi thiệt hại ước tính), và độ chính xác của bộ phát hiện trên dữ liệu mô phỏng có đáp án. Luôn gọi công cụ này đầu tiên.',
    parameters: S({}),
    schema: z.object({}).passthrough(),
    async run(_a, ctx) {
      needAdmin(ctx);
      const scan = await latestScan(ctx);
      if (!scan) return { note: 'Chưa có lượt quét nào. Hãy đề nghị quản trị viên bấm "Quét ngay".' };
      const fresh = await FraudCase.find({ code: { $in: [...(scan.newCaseCodes || []), ...(scan.escalatedCaseCodes || [])] } }).lean();
      const open = await FraudCase.find({ status: { $in: ['NEW', 'REVIEWING'] } }).lean();
      const rank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
      const money = (c) => (c.impact?.revenueLossVnd || 0) + (c.impact?.refundExposureVnd || 0) + (c.impact?.fakeGmvVnd || 0) * 0.1;
      open.sort((a, b) => rank[b.severity] - rank[a.severity] || money(b) - money(a));
      trace(ctx, `Đọc kết quả lượt quét: ${scan.stats?.findings ?? 0} ca phát hiện, ${scan.newCaseCodes?.length || 0} ca mới, ${scan.escalatedCaseCodes?.length || 0} ca nặng thêm`);
      const ev = scan.evaluation || {};
      return {
        scanned_at: scan.startedAt, window_days: scan.windowDays, stats: scan.stats,
        new_or_escalated: fresh.map((c) => ({ ...compactCase(c), is_new: scan.newCaseCodes.includes(c.code) })),
        top_open_cases: open.slice(0, 12).map(compactCase),
        open_cases_total: open.length,
        self_check_on_synthetic_answer_key: { precision: ev.precision, recall: ev.recall, true_positive: ev.tp, false_positive: ev.fp, missed: ev.fn, misses: (ev.rows || []).filter((r) => ['FN', 'FP'].includes(r.outcome)).map((r) => ({ entity: r.entityCode, outcome: r.outcome, scenario: r.scenario })), flagged_outside_answer_key: (ev.outsideAnswerKey || []).length, note: ev.note },
        note: 'Mọi số liệu và mã ca do máy chủ tính. Chỉ dùng các mã ca (FC-xxxx) xuất hiện ở đây.',
      };
    },
  },
  trust_list_cases: {
    description: 'Liệt kê các ca theo bộ lọc: loại vi phạm (detector), mức độ, trạng thái. Dùng khi quản trị viên hỏi "liệt kê các shop thao túng đánh giá / lừa đảo / bán hàng giả…". detector: BRUSHING (tự mua đẩy lượt bán), REVIEW_MANIPULATION (thao túng đánh giá), OFF_PLATFORM (kéo khách ngoài sàn), FEE_EVASION (lách phí), FAKE_DISCOUNT (giảm giá ảo), COUNTERFEIT (hàng giả), NON_DELIVERY (nhận tiền không giao), LINKED_ACCOUNTS (nhiều shop cùng chủ/lách lệnh khóa), REFUND_ABUSE (người mua lạm dụng hoàn tiền). Có thể truyền nhiều detector.',
    parameters: S({
      detectors: { type: 'array', items: { type: 'string', enum: Object.keys(DETECTORS) }, description: 'Các loại vi phạm cần lọc; bỏ trống = tất cả' },
      severity: str('Mức tối thiểu', { enum: ['MEDIUM', 'HIGH', 'CRITICAL'] }),
      status: str('open = đang mở (mặc định), all = mọi trạng thái', { enum: ['open', 'all'] }),
    }),
    schema: z.object({ detectors: z.array(z.enum(Object.keys(DETECTORS))).max(9).optional(), severity: z.enum(['MEDIUM', 'HIGH', 'CRITICAL']).optional(), status: z.enum(['open', 'all']).optional() }),
    async run(a, ctx) {
      needAdmin(ctx);
      const q = {};
      if (a.detectors?.length) q.detector = { $in: a.detectors };
      if ((a.status || 'open') === 'open') q.status = { $in: ['NEW', 'REVIEWING'] };
      const rank = { CRITICAL: 3, HIGH: 2, MEDIUM: 1 };
      const items = (await FraudCase.find(q).lean()).filter((c) => !a.severity || rank[c.severity] >= rank[a.severity]).sort((x, y) => rank[y.severity] - rank[x.severity] || y.score - x.score);
      trace(ctx, `Lọc ca: ${a.detectors?.join(', ') || 'mọi loại'} → ${items.length} ca`);
      return { total: items.length, cases: items.slice(0, 30).map(compactCase), note: items.length ? 'Chỉ liệt kê các ca này; không thêm shop nào khác.' : 'Không có ca nào khớp bộ lọc — nói rõ là hiện không phát hiện.' };
    },
  },
  trust_case_detail: {
    description: 'Chi tiết một ca theo mã FC-xxxx: tín hiệu, bằng chứng (mã đơn/đánh giá/niêm yết/yêu cầu trả hàng), thiệt hại ước tính, đề xuất xử lý, lịch sử xử lý của quản trị viên.',
    parameters: S({ case_code: str('Mã ca, ví dụ FC-0003') }, ['case_code']),
    schema: z.object({ case_code: z.string().regex(/^FC-\d{4}$/) }),
    async run(a, ctx) {
      needAdmin(ctx);
      const c = await FraudCase.findOne({ code: a.case_code }).lean();
      if (!c) throw new ToolError('NOT_FOUND', `Không có ca ${a.case_code}.`);
      trace(ctx, `Xem chi tiết ca ${c.code} (${DETECTORS[c.detector]?.label})`);
      return { ...compactCase(c), signals: c.signals, evidence: c.evidence, history: (c.history || []).slice(-6).map((h) => ({ at: h.at, by: h.actor, action: h.action, note: h.note })) };
    },
  },
  trust_entity_cases: {
    description: 'Tất cả các ca liên quan tới một gian hàng (mã SLR-xxx) hoặc người mua (email), kể cả ca của các gian hàng liên kết — để gộp nhiều tín hiệu về cùng một đối tượng.',
    parameters: S({ entity: str('Mã gian hàng SLR-xxx hoặc email người mua') }, ['entity']),
    schema: z.object({ entity: z.string().min(3).max(120) }),
    async run(a, ctx) {
      needAdmin(ctx);
      const s = /^SLR-\d{3,5}$/.test(a.entity) ? await Seller.findOne({ code: a.entity }, 'code displayName status verificationStatus joinedAt payoutHold').lean() : null;
      const u = !s && a.entity.includes('@') ? await User.findOne({ email: a.entity.toLowerCase() }, 'email name returnsRestricted').lean() : null;
      if (!s && !u) throw new ToolError('NOT_FOUND', `Không tìm thấy ${a.entity}.`);
      const id = (s || u)._id;
      const cases = await FraudCase.find({ $or: [{ entityId: id }, { relatedSellerIds: id }] }).lean();
      trace(ctx, `Gộp các ca của ${a.entity}: ${cases.length} ca`);
      return { entity: s ? { code: s.code, name: s.displayName, status: s.status, verification: s.verificationStatus, joined: s.joinedAt, payout_hold: s.payoutHold } : { email: u.email, name: u.name, returns_restricted: u.returnsRestricted }, cases: cases.map(compactCase) };
    },
  },
};
