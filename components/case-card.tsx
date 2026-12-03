"use client";

import { useState, type ReactNode } from "react";
import { CASE_VERDICT_LABEL, type AgentName, type CaseResult, type CaseVerdict, type EvidenceItem, type IndicatorStatus, type LookupStatus, type RiskLevel } from "@/lib/schema/check";
import { VERDICT_LABEL, vnd } from "@/lib/ui/check-state";
import { getFamilyKey } from "@/lib/ui/family-key";
import { deadlineIcs } from "@/lib/ui/ics";
import { IconAlert, IconCalendar, IconCheck, IconCheckCircle, IconChevron, IconCopy, IconExternal, IconHelp, IconShare, IconShield, IconStop, IconUsers } from "./icons";
import { btn, cardFlat, refChip } from "./ui";

// Phiếu kiểm chế độ bảo vệ ("Xanh tin cậy"):
// - Thẻ kết luận màu đặc; rủi ro cao dùng nền xanh đậm + đồng hồ kim đỏ + 3 việc làm ngay ngay dưới.
// - Tài khoản nhận tiền hiển thị như thẻ ngân hàng (số đã che); chi tiết đối chiếu nằm trong mục mở rộng.
// - Mỗi dấu hiệu gắn trích dẫn [1], [2] cuộn thẳng tới phần bằng chứng bên dưới.

const UI: Record<CaseVerdict, { icon: (p: { className?: string }) => ReactNode; bg: string; titleCls: string }> = {
  rui_ro_cao: { icon: IconStop, bg: "bg-hero", titleCls: "text-[#ff9a9c]" },
  can_xac_minh: { icon: IconAlert, bg: "bg-verdict-wait", titleCls: "text-white" },
  chua_thay_dau_hieu: { icon: IconShield, bg: "bg-verdict-unknown", titleCls: "text-white" },
  co_co_so: { icon: IconCheckCircle, bg: "bg-verdict-go", titleCls: "text-white" },
  can_bo_sung: { icon: IconAlert, bg: "bg-verdict-wait", titleCls: "text-white" },
  chua_xac_dinh: { icon: IconHelp, bg: "bg-verdict-unknown", titleCls: "text-white" },
  chua_du_du_lieu: { icon: IconHelp, bg: "bg-verdict-unknown", titleCls: "text-white" },
};

/** Vị trí kim đồng hồ rủi ro (0 = thấp, 1 = cao). */
const GAUGE: Partial<Record<RiskLevel, number>> = { low: 0.16, medium: 0.5, high: 0.88 };

function Gauge({ level }: { level: number }) {
  const a = Math.PI * (1 - level);
  const x = 100 + 80 * Math.cos(a);
  const y = 100 - 80 * Math.sin(a);
  const nx = 100 + 58 * Math.cos(a);
  const ny = 100 - 58 * Math.sin(a);
  const color = level > 0.66 ? "#ff6b6e" : level > 0.33 ? "#f2a33a" : "#3ddc97";
  return (
    <svg viewBox="0 0 200 116" aria-hidden className="mx-auto w-52 sm:w-56">
      <path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="rgb(189 232 245 / 0.22)" strokeWidth="16" strokeLinecap="round" />
      <path d={`M20 100A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" />
      <line x1="100" y1="100" x2={nx.toFixed(1)} y2={ny.toFixed(1)} stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="100" cy="100" r="9" fill="#fff" />
    </svg>
  );
}

const NAME_SHORT = (lookup: LookupStatus, match: string) =>
  lookup === "LOOKUP_OK" && match !== "unknown" ? (match === "true" ? "Khớp tên" : "Không khớp tên") : lookup === "ACCOUNT_NOT_FOUND" ? "Không tìm thấy" : "Chưa xác minh";
const INDICATOR_SHORT: Record<IndicatorStatus, string> = {
  MATCH_FOUND: "Có cảnh báo",
  NO_MATCH: "Chưa thấy",
  NOT_AUTHORIZED: "Chưa tra được",
  SOURCE_UNAVAILABLE: "Chưa tra được",
  STALE_DATA: "Dữ liệu cũ",
};

const daysLeft = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" }));
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d).getTime() - today.getTime()) / 86_400_000);
};

const SEVERITY = {
  nang: { label: "Nặng", cls: "bg-stop text-white" },
  vua: { label: "Vừa", cls: "bg-wait text-white" },
  nhe: { label: "Nhẹ", cls: "bg-unknown-soft text-unknown" },
} as const;

const AGENT_LABEL: Record<AgentName, string> = {
  orchestrator: "Điều phối",
  shopping: "Mua sắm",
  payment_scam: "Thanh toán & lừa đảo",
  after_sales: "Sau mua",
  family_guardian: "Gia đình",
};

const LOOKUP_TEXT: Record<LookupStatus, string> = {
  LOOKUP_OK: "Đã tra tên chủ tài khoản qua nguồn tra cứu",
  ACCOUNT_NOT_FOUND: "Nguồn tra cứu báo không tìm thấy tài khoản",
  BANK_UNSUPPORTED: "Ngân hàng này chưa hỗ trợ tra cứu tự động",
  INPUT_INVALID: "Chưa đủ thông tin để tra tên người nhận",
  NOT_AUTHORIZED: "Chưa kiểm tra được tên chủ tài khoản tự động — hãy đối chiếu tên trên app ngân hàng",
  RATE_LIMITED: "Nguồn tra cứu đang quá tải",
  SOURCE_UNAVAILABLE: "Nguồn tra cứu tạm không phản hồi",
  MANUAL_UNVERIFIED: "Tên do bạn cung cấp, chưa xác minh",
};

const INDICATOR_TEXT: Record<IndicatorStatus, string> = {
  MATCH_FOUND: "Có trong danh sách cảnh báo",
  NO_MATCH: "Không thấy trong danh sách cảnh báo – không có nghĩa là an toàn",
  NOT_AUTHORIZED: "Chưa đối chiếu được với danh sách cảnh báo đối tác",
  SOURCE_UNAVAILABLE: "Nguồn cảnh báo tạm không phản hồi",
  STALE_DATA: "Dữ liệu cảnh báo đã cũ",
};

const SOURCE_LABEL: Record<EvidenceItem["verification_status"], string> = {
  observed_not_independently_verified: "Thấy trong nội dung bạn gửi, chưa xác minh độc lập",
  verified_by_api: "Kết quả từ nguồn tra cứu",
  official_source: "Nguồn chính thức",
  draft_knowledge: "Tài liệu tham khảo của TuTin",
  unverified: "Chưa xác minh",
};

const hhmm = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const ddmm = (iso: string) => iso.split("-").reverse().join("/");

function Refs({ ids, order, onJump }: { ids: string[]; order: Map<string, number>; onJump?: () => void }) {
  const nums = [...new Set(ids.map((id) => order.get(id)).filter((n): n is number => n !== undefined))];
  if (!nums.length) return null;
  return (
    <span className="whitespace-nowrap">
      {nums.map((n) => (
        <a
          key={n}
          href={`#bang-chung-${n}`}
          onClick={onJump}
          aria-label={`Bằng chứng ${n}`}
          className={refChip}
        >
          {n}
        </a>
      ))}
    </span>
  );
}

function Section({
  title,
  children,
  defaultOpen = false,
  open: controlledOpen,
  onToggle,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (next: boolean) => void;
}) {
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? localOpen;
  const toggle = () => {
    const next = !isOpen;
    if (onToggle) onToggle(next);
    else setLocalOpen(next);
  };
  return (
    <div className="border-t border-line first:border-t-0">
      <button type="button" onClick={toggle} aria-expanded={isOpen} className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left text-lg font-extrabold text-ink">
        {title}
        <IconChevron className={`size-5 shrink-0 text-ink-3 transition-transform duration-200 ease-out ${isOpen ? "rotate-90" : ""}`} />
      </button>
      {isOpen && <div className="pb-5">{children}</div>}
    </div>
  );
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)} className={`${btn.primary} w-full`}>
      <IconCopy className="size-5" />
      {copied ? done : label}
    </button>
  );
}

function FamilyAlert({ checkId, label }: { checkId: string; label: string }) {
  const [state, setState] = useState<{ phase: "idle" | "busy" | "pending" | "done" | "error"; text?: string }>({ phase: "idle" });
  const send = async () => {
    const key = getFamilyKey();
    if (!key) return setState({ phase: "error", text: "Máy này chưa liên kết người thân." });
    setState({ phase: "busy" });
    try {
      const res = await fetch("/api/family/alert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner_key: key, check_id: checkId }) });
      const body = (await res.json().catch(() => ({}))) as { sent?: number; duplicate?: number; pending?: number; failed?: number; message?: string };
      if (!res.ok) return setState({ phase: "error", text: body.message ?? "Chưa gửi được, bạn thử lại nhé." });
      if (body.pending || body.failed) {
        const confirmed = (body.sent ?? 0) + (body.duplicate ?? 0);
        const prefix = confirmed ? `Đã gửi cảnh báo cho ${confirmed} người thân. ` : "";
        return setState(
          body.failed
            ? { phase: "error", text: `${prefix}Có cảnh báo chưa gửi được. Bạn có thể thử lại.` }
            : { phase: "pending", text: `${prefix}Đang chờ xác nhận gửi. Bạn có thể thử gửi lại sau ít giây.` },
        );
      }
      // Chỉ báo "đã gửi" khi dịch vụ email xác nhận (Architecture mục 7: trạng thái thực thi thật).
      if (body.sent) setState({ phase: "done", text: `Đã gửi cảnh báo cho ${body.sent} người thân. Hãy gọi điện cho họ nữa nhé.` });
      else if (body.duplicate) setState({ phase: "done", text: "Phiếu kiểm này đã được gửi cho người thân trước đó." });
      else setState({ phase: "error", text: "Chưa gửi được, bạn thử lại nhé." });
    } catch {
      setState({ phase: "error", text: "Không kết nối được, bạn kiểm tra mạng nhé." });
    }
  };
  if (state.phase === "done")
    return (
      <p role="status" className="flex items-start gap-2.5 rounded-lg bg-go-soft p-4 text-lg leading-relaxed text-go">
        <IconCheck className="mt-1 size-5 shrink-0" /> {state.text}
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={send} disabled={state.phase === "busy"} className={`${btn.outline} w-full`}>
        <IconUsers className="size-5" />
        {state.phase === "busy" ? "Đang gửi…" : state.phase === "pending" ? "Thử gửi lại" : label}
      </button>
      {state.phase === "pending" && (
        <p role="status" className="text-base text-ink-2">
          {state.text}
        </p>
      )}
      {state.phase === "error" && (
        <p role="alert" className="text-base font-semibold text-stop">
          {state.text}
        </p>
      )}
    </div>
  );
}

export function CaseCard({
  result,
  checkId,
  shareUrl,
  onNew,
  onCheckProduct,
  readOnly = false,
}: {
  result: CaseResult;
  checkId?: string;
  shareUrl?: string;
  onNew: () => void;
  onCheckProduct?: (url: string) => void;
  /** Trang chia sẻ /r/[id]: không có nút báo người thân. */
  readOnly?: boolean;
}) {
  const ui = UI[result.verdict];
  const label = CASE_VERDICT_LABEL[result.verdict];
  const order = new Map(result.evidence.map((e, i) => [e.id, i + 1]));
  const [shared, setShared] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(result.evidence.length > 0 && result.evidence.length <= 5);
  const pay = result.payment;
  const as = result.after_sales;
  const fam = result.family;
  const advice = result.actions.filter((a) => a.type === "advise" || a.type === "incident" || a.type === "verify_official");
  const alert = result.actions.find((a) => a.type === "alert_family");
  const calendar = result.actions.find((a) => a.type === "add_calendar");
  const urgent = result.risk_level === "high";
  const gauge = GAUGE[result.risk_level];
  const openEvidence = () => setEvidenceOpen(true);

  const share = async () => {
    const text = `TuTin kiểm giúp: ${label}. ${result.headline}`;
    const url = shareUrl ?? window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: "TuTin", text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setShared(true);
      }
    } catch {
      /* người dùng hủy */
    }
  };

  const downloadIcs = () => {
    if (!as?.deadline) return;
    const ics = deadlineIcs(as.deadline.date, "Hạn đổi trả đơn hàng (TuTin)", `Hạn tính theo: ${as.deadline.basis}. Gửi yêu cầu trong ứng dụng sàn trước ngày này.`);
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "han-doi-tra.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-lg font-extrabold text-ink">
          {result.task === "sau_mua" ? "Hỗ trợ sau mua" : result.task === "gia_dinh" ? "Kiểm giúp người thân" : result.task === "tong_hop" ? "Kiểm thanh toán và đơn hàng" : "Kiểm trước khi chuyển tiền"}
        </p>
        <p className="text-sm font-semibold text-ink-3">{result.agents.map((a) => AGENT_LABEL[a]).join(" · ")}</p>
      </header>

      {/* Phiếu kết luận */}
      <section aria-label="Kết luận" className={`${ui.bg} stamp relative overflow-hidden rounded-lg px-5 pb-6 pt-5 text-white shadow-card`}>
        <span aria-hidden className="rings -right-24 -top-24 w-72" />
        {pay && gauge !== undefined ? (
          <div className="relative">
            <Gauge level={gauge} />
            <p className="-mt-1 flex justify-between px-10 text-sm font-bold text-white/75 sm:px-14">
              <span>Thấp</span>
              <span>Cao</span>
            </p>
          </div>
        ) : (
          <span className="relative inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-sm font-extrabold">
            <ui.icon className="size-4" /> Kết luận
          </span>
        )}
        <h1 className={`relative mt-3 text-[2rem] font-extrabold leading-[1.1] tracking-[-0.04em] sm:text-[2.25rem] ${ui.titleCls} ${pay && gauge !== undefined ? "text-center" : ""}`}>{label}</h1>
        <p className={`relative mt-2.5 text-lg font-semibold leading-relaxed text-white/95 ${pay && gauge !== undefined ? "text-center" : ""}`}>{result.headline}</p>
        {result.verdict === "chua_thay_dau_hieu" && (
          <p className="relative mt-3 text-base leading-relaxed text-white/90">Chỉ nghĩa là TuTin chưa thấy tín hiệu đáng kể trong nội dung đã kiểm – không bảo đảm an toàn.</p>
        )}
        {result.partial && <p className="relative mt-3 text-base text-white/90">Một phần kiểm tra chưa xong, kết quả có thể chưa đầy đủ.</p>}
      </section>

      {fam && urgent && (
        <section className={`${cardFlat} p-5`}>
          <h2 className="text-lg font-extrabold text-ink">Làm ngay</h2>
          <ol className="mt-3 flex flex-col gap-3">
            {fam.simple_steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3 text-lg font-semibold leading-relaxed text-ink">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-stop-soft text-base font-extrabold text-stop">{i + 1}</span>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {result.findings.length > 0 && (
        <section className={`${cardFlat} p-5`}>
          <h2 className="text-lg font-extrabold text-ink">{result.task === "sau_mua" ? "Điểm đối chiếu được" : "Dấu hiệu TuTin thấy"}</h2>
          <ul className="mt-3 flex flex-col gap-4">
            {result.findings.slice(0, 6).map((f) => {
              // Bong bóng trích dẫn chỉ cho chữ trong tin nhắn / mã QR của người dùng; đoạn trang web, kịch bản hay ghi chú
              // của TuTin nằm ở mục Bằng chứng (số [n]) – tránh trông như câu trong tin nhắn.
              const quote = f.evidence_ids
                .map((id) => result.evidence.find((e) => e.id === id))
                .find((e) => e?.excerpt && (e.source_type === "user_text" || e.source_type === "user_qr"))?.excerpt;
              return (
                <li key={f.id} className="flex flex-col gap-2">
                  <div className="flex items-start gap-3 text-lg leading-relaxed text-ink">
                    <span className={`mt-1 shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${SEVERITY[f.severity].cls}`}>{SEVERITY[f.severity].label}</span>
                    <span className="min-w-0 font-semibold">
                      {f.text}
                      <Refs ids={f.evidence_ids} order={order} onJump={openEvidence} />
                    </span>
                  </div>
                  {quote && <p className="ml-1 max-w-[34rem] rounded-[6px_18px_18px_18px] bg-surface-alt px-4 py-2.5 text-base leading-relaxed text-ink-2">“{quote}”</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {pay?.account_masked && (
        <section aria-label="Tài khoản nhận tiền" className="relative overflow-hidden rounded-lg bg-card-blue p-5 text-white shadow-card">
          <span aria-hidden className="rings -right-28 -top-20 w-72" />
          <div className="relative flex items-center justify-between gap-3">
            <p className="text-lg font-extrabold">{pay.bank?.short_name ?? pay.bank?.name ?? "Tài khoản nhận"}</p>
            <span aria-hidden className="h-7 w-10 rounded-lg bg-gradient-to-br from-sky to-mid" />
          </div>
          <p className="relative mt-6 font-mono text-[1.5rem] font-bold tracking-[0.12em]">{pay.account_masked}</p>
          <div className="relative mt-4 flex justify-between gap-4 text-sm">
            <p>
              <span className="block text-white/70">Chủ tài khoản</span>
              <span className={`block text-base font-bold ${pay.lookup_status === "LOOKUP_OK" && pay.name_match === "true" ? "text-[#7fe3b5]" : "text-[#ffc46b]"}`}>
                {NAME_SHORT(pay.lookup_status, pay.name_match)}
              </span>
            </p>
            <p className="text-right">
              <span className="block text-white/70">Danh sách cảnh báo</span>
              <span className={`block text-base font-bold ${pay.indicator_status === "MATCH_FOUND" ? "text-[#ff9a9c]" : "text-[#ffc46b]"}`}>{INDICATOR_SHORT[pay.indicator_status]}</span>
            </p>
          </div>
        </section>
      )}

      {/* Kiểm món hàng (Shopping Agent) */}
      {result.product && (
        <section className={`${cardFlat} flex flex-col gap-2 p-5`}>
          <p className="text-base font-bold text-ink-3">Món hàng trong tin nhắn</p>
          <p className="text-lg font-bold leading-snug text-ink">{result.product.name}</p>
          <p className="text-lg leading-relaxed text-ink">
            <span className="font-bold">{VERDICT_LABEL[result.product.verdict]}:</span> {result.product.headline}
          </p>
          {result.product.url && onCheckProduct && (
            <button type="button" onClick={() => onCheckProduct(result.product!.url!)} className={`${btn.quiet} self-start text-base`}>
              Xem phiếu kiểm món hàng đầy đủ
            </button>
          )}
        </section>
      )}

      {/* Khác biệt + khiếu nại (After-Sales Agent) */}
      {as && (as.differences.length > 0 || as.complaint_draft || as.deadline || as.checklist.length > 0) && (
        <section className={`${cardFlat} flex flex-col gap-5 p-5`}>
          {as.differences.length > 0 && (
            <div>
              <h2 className="text-lg font-extrabold text-ink">Đặt và nhận khác nhau</h2>
              <table className="mt-3 w-full border-collapse text-left text-lg">
                <thead>
                  <tr className="text-sm text-ink-3">
                    <th className="pb-2 pr-3 font-bold">Điểm lệch</th>
                    <th className="pb-2 pr-3 font-bold">Bạn đặt</th>
                    <th className="pb-2 font-bold">Bạn nhận</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line border-t border-line">
                  {as.differences.map((d) => (
                    <tr key={d.attribute}>
                      <td className="py-3 pr-3 font-semibold text-ink-3">{d.attribute}</td>
                      <td className="py-3 pr-3 font-semibold text-ink">{d.ordered}</td>
                      <td className="py-3 font-extrabold text-stop">
                        {d.received}
                        <Refs ids={d.evidence_ids} order={order} onJump={openEvidence} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(as.deadline || as.checklist.length > 0) && (
            <div className="grid grid-cols-2 gap-3">
              {as.deadline && (
                <div className={`relative overflow-hidden rounded-2xl bg-hero p-4 text-white ${as.checklist.length ? "" : "col-span-2"}`}>
                  <p className="text-base font-medium text-white/80">{daysLeft(as.deadline.date) >= 0 ? "Còn lại" : "Đã quá hạn"}</p>
                  <p className="mt-1 text-[2.25rem] font-extrabold leading-none tracking-[-0.04em] text-sky">
                    {Math.abs(daysLeft(as.deadline.date))}
                    <span className="ml-1 text-base font-bold tracking-normal text-white">ngày</span>
                  </p>
                  <p className="mt-1.5 text-base text-white/80">Hạn {ddmm(as.deadline.date)}</p>
                </div>
              )}
              {as.checklist.length > 0 && (
                <div className={`rounded-2xl bg-surface-alt p-4 ${as.deadline ? "" : "col-span-2"}`}>
                  <p className="text-base font-medium text-ink-3">Bằng chứng</p>
                  <p className="mt-1 text-[2.25rem] font-extrabold leading-none tracking-[-0.04em] text-ink">
                    {as.checklist.filter((c) => c.have).length}
                    <span className="text-lg font-bold tracking-normal text-ink-3">/{as.checklist.length}</span>
                  </p>
                  <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
                    <div className="h-full rounded-full bg-go" style={{ width: `${(as.checklist.filter((c) => c.have).length / as.checklist.length) * 100}%` }} />
                  </div>
                </div>
              )}
            </div>
          )}
          {as.checklist.length > 0 && (
            <div>
              <h2 className="text-lg font-extrabold text-ink">Bằng chứng nên có</h2>
              <ul className="mt-2 flex flex-col divide-y divide-line">
                {as.checklist.map((c) => (
                  <li key={c.item} className="flex items-center gap-3 py-3 text-lg leading-snug text-ink">
                    <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${c.have ? "bg-go text-white" : "border-2 border-line-strong"}`}>
                      {c.have && <IconCheck className="size-4" />}
                    </span>
                    <span className={c.have ? "font-semibold" : "text-ink-2"}>
                      {c.item}
                      {!c.have && <span className="sr-only"> (chưa có)</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {as.deadline && (
            <div className="flex flex-col gap-2 border-t border-line pt-4">
              <p className="text-base leading-relaxed text-ink-2">Hạn tính theo {as.deadline.basis}. Hạn chính xác xem trong trang đơn hàng.</p>
              {calendar && (
                <button type="button" onClick={downloadIcs} className={`${btn.outline} self-start px-5 text-base`}>
                  <IconCalendar className="size-5" /> Thêm nhắc hạn vào lịch
                </button>
              )}
            </div>
          )}
          {as.complaint_draft && (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              <h2 className="text-lg font-extrabold text-ink">Bản nháp khiếu nại</h2>
              <p className="text-base leading-relaxed text-ink-2">TuTin soạn từ những gì bạn kể. Đọc lại, điền mã đơn, rồi dán vào mục trả hàng của ứng dụng – TuTin không tự gửi.</p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-2xl bg-paper p-4 font-sans text-base leading-relaxed text-ink">{as.complaint_draft}</pre>
              <CopyButton text={as.complaint_draft} label="Chép bản nháp khiếu nại" done="Đã chép, dán vào ứng dụng nhé" />
            </div>
          )}
        </section>
      )}

      {/* Nên làm */}
      {advice.length > 0 && (
        <section className={`${cardFlat} flex flex-col gap-3 p-5`}>
          <h2 className="text-lg font-extrabold text-ink">Nên làm</h2>
          <ul className="flex flex-col divide-y divide-line">
            {advice.slice(0, 4).map((a, i) => (
              <li key={i} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <p className={`text-lg font-bold leading-snug ${a.type === "incident" ? "text-stop" : "text-ink"}`}>{a.label}</p>
                {a.text && <p className="text-lg leading-relaxed text-ink-2">{a.text}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Hành động */}
      <div className="flex flex-col gap-3">
        {!readOnly && alert && checkId && <FamilyAlert checkId={checkId} label={alert.label} />}
        <button type="button" onClick={share} className={`${urgent && !( !readOnly && alert && checkId ) ? btn.danger : urgent ? btn.secondary : btn.primary} w-full`}>
          <IconShare className="size-5" />
          {shared ? "Đã sao chép, dán vào Zalo nhé" : "Gửi người thân xem"}
        </button>
        <p className="-mt-1 text-center text-base text-ink-3">Link đã che số tài khoản, số điện thoại và mã bí mật.</p>
      </div>

      {/* Chi tiết đối chiếu */}
      <div className={`${cardFlat} px-5`}>
        {pay && (pay.bank || pay.account_masked || pay.urls.length > 0) && (
          <Section title="Người nhận tiền và link" defaultOpen={urgent}>
            <dl className="divide-y divide-line text-lg">
              {pay.bank && (
                <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                  <dt className="text-base font-semibold text-ink-3">Ngân hàng</dt>
                  <dd className="font-semibold text-ink">{pay.bank.short_name ? `${pay.bank.short_name} – ${pay.bank.name}` : pay.bank.name}</dd>
                </div>
              )}
              {pay.account_masked && (
                <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                  <dt className="text-base font-semibold text-ink-3">Số tài khoản</dt>
                  <dd className="font-mono font-semibold text-ink">{pay.account_masked}</dd>
                </div>
              )}
              {pay.amount_vnd && (
                <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                  <dt className="text-base font-semibold text-ink-3">Số tiền trong QR</dt>
                  <dd className="font-semibold tabular-nums text-ink">{vnd(pay.amount_vnd)}</dd>
                </div>
              )}
              {pay.account_masked && (
                <>
                  <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                    <dt className="text-base font-semibold text-ink-3">Tên chủ tài khoản</dt>
                    <dd className="text-ink">
                      {LOOKUP_TEXT[pay.lookup_status]}
                      {pay.lookup_status === "LOOKUP_OK" && pay.name_match !== "unknown" ? (pay.name_match === "true" ? " – khớp" : " – không khớp") : ""}
                    </dd>
                  </div>
                  <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                    <dt className="text-base font-semibold text-ink-3">Danh sách cảnh báo</dt>
                    <dd className="text-ink">{INDICATOR_TEXT[pay.indicator_status]}</dd>
                  </div>
                </>
              )}
              {pay.urls.map((u, i) => (
                <div key={`${u.host}-${i}`} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[170px_1fr] sm:gap-3">
                  <dt className="font-mono text-base font-semibold text-ink-3">{u.host}</dt>
                  <dd className="text-ink">
                    {u.notes.length ? u.notes.join("; ") : "Không thấy dấu hiệu bất thường ở tên miền"} · {INDICATOR_TEXT[u.status].replace("danh sách cảnh báo", "danh sách trang nguy hiểm")}
                  </dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        {result.missing_information.length > 0 && (
          <Section title="Phần chưa xác minh được" defaultOpen={!urgent}>
            <ul className="flex list-disc flex-col gap-2 pl-5 text-lg leading-relaxed text-ink">
              {result.missing_information.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </Section>
        )}

        {as && as.policy_notes.length > 0 && (
          <Section title="Chính sách tham khảo">
            <ul className="flex flex-col gap-3 text-lg leading-relaxed text-ink">
              {as.policy_notes.map((p, i) => (
                <li key={i}>
                  {p.text}
                  <Refs ids={p.evidence_ids} order={order} onJump={openEvidence} />
                </li>
              ))}
            </ul>
          </Section>
        )}

        {fam && !urgent && (
          <Section title={fam.verdict === "de_xuat_nho_nguoi_than" ? "Nên nhờ người thân xem cùng" : "Các bước dễ làm"}>
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-lg leading-relaxed text-ink">
              {fam.simple_steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </Section>
        )}

        <Section title={`Bằng chứng và nguồn (${result.evidence.length})`} open={evidenceOpen} onToggle={setEvidenceOpen}>
          <ol className="flex flex-col gap-4">
            {result.evidence.map((e, i) => (
              <li key={e.id} id={`bang-chung-${i + 1}`} className="flex scroll-mt-28 gap-3 text-base leading-relaxed lg:scroll-mt-6">
                <span className="mt-0.5 inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-lg bg-surface-alt px-1.5 font-mono text-sm font-bold text-brand-ink">{i + 1}</span>
                <span className="min-w-0">
                  {e.url ? (
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                      {e.label} <IconExternal className="inline size-4" />
                    </a>
                  ) : (
                    <span className="font-semibold text-ink">{e.label}</span>
                  )}
                  {e.excerpt && <span className="mt-1.5 block rounded-2xl bg-paper px-3 py-2 text-ink">“{e.excerpt}”</span>}
                  <span className="mt-1 block text-ink-3">
                    {SOURCE_LABEL[e.verification_status]} · {hhmm(e.retrieved_at)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      <button type="button" onClick={onNew} className={`${btn.secondary} w-full`}>
        Kiểm tra việc khác
      </button>

      <p className="text-base leading-relaxed text-ink-3">
        Kết quả mang tính tham khảo, kiểm lúc {hhmm(result.checked_at)}. TuTin không chuyển tiền, không chặn giao dịch và không kết luận ai phạm tội – chỉ nêu dấu hiệu có bằng chứng.
        {result.uses_draft_knowledge ? " Một số hướng dẫn lấy từ kho kịch bản và chính sách TuTin đang hoàn thiện." : ""}
      </p>
    </article>
  );
}
