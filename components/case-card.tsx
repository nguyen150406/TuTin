"use client";

import { useState, type ReactNode } from "react";
import { CASE_VERDICT_LABEL, type AgentName, type CaseResult, type CaseVerdict, type EvidenceItem, type IndicatorStatus, type LookupStatus } from "@/lib/schema/check";
import { VERDICT_LABEL, vnd } from "@/lib/ui/check-state";
import { getFamilyKey } from "@/lib/ui/family-key";
import { deadlineIcs } from "@/lib/ui/ics";
import { IconAlert, IconCalendar, IconCheck, IconCheckCircle, IconChevron, IconCopy, IconExternal, IconHelp, IconShare, IconShield, IconStop, IconUsers } from "./icons";
import { btn, card, cardFlat } from "./ui";

// Phiếu kiểm chế độ bảo vệ (Architecture mục 8): kết luận theo loại nhiệm vụ, dấu hiệu có bằng chứng, phần chưa xác minh,
// hành động phù hợp. Cùng ngôn ngữ "phiếu kiểm" với thẻ thẩm định (DESIGN.md): phần màu = kết luận, răng cưa, phần trắng = lý do.

const UI: Record<CaseVerdict, { icon: (p: { className?: string }) => ReactNode; slip: string; badge: string; text: string }> = {
  rui_ro_cao: { icon: IconStop, slip: "bg-stop-soft", badge: "bg-stop text-white", text: "text-stop" },
  can_xac_minh: { icon: IconAlert, slip: "bg-wait-soft", badge: "bg-wait text-white", text: "text-wait" },
  // "Chưa thấy dấu hiệu" không phải "an toàn" → màu trung tính, không dùng màu xanh "nên".
  chua_thay_dau_hieu: { icon: IconShield, slip: "bg-unknown-soft", badge: "bg-unknown text-white", text: "text-unknown" },
  co_co_so: { icon: IconCheckCircle, slip: "bg-go-soft", badge: "bg-go text-white", text: "text-go" },
  can_bo_sung: { icon: IconAlert, slip: "bg-wait-soft", badge: "bg-wait text-white", text: "text-wait" },
  chua_xac_dinh: { icon: IconHelp, slip: "bg-unknown-soft", badge: "bg-unknown text-white", text: "text-unknown" },
  chua_du_du_lieu: { icon: IconHelp, slip: "bg-unknown-soft", badge: "bg-unknown text-white", text: "text-unknown" },
};

const SEVERITY = {
  nang: { label: "Nặng", cls: "bg-stop text-white" },
  vua: { label: "Vừa", cls: "bg-wait-soft text-wait ring-1 ring-wait-line" },
  nhe: { label: "Nhẹ", cls: "bg-unknown-soft text-unknown ring-1 ring-unknown-line" },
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
  BANK_UNSUPPORTED: "Ngân hàng này chưa hỗ trợ tra cứu",
  INPUT_INVALID: "Chưa đủ thông tin để tra tên người nhận",
  NOT_AUTHORIZED: "Chưa tra tên người nhận – TuTin chưa được cấp quyền tra cứu",
  RATE_LIMITED: "Nguồn tra cứu đang quá tải",
  SOURCE_UNAVAILABLE: "Nguồn tra cứu đang lỗi",
  MANUAL_UNVERIFIED: "Tên do bạn cung cấp, chưa xác minh",
};

const INDICATOR_TEXT: Record<IndicatorStatus, string> = {
  MATCH_FOUND: "Có trong danh sách cảnh báo",
  NO_MATCH: "Không thấy trong danh sách cảnh báo – không có nghĩa là an toàn",
  NOT_AUTHORIZED: "Chưa tra danh sách cảnh báo – TuTin chưa có quyền truy cập",
  SOURCE_UNAVAILABLE: "Nguồn cảnh báo đang lỗi",
  STALE_DATA: "Dữ liệu cảnh báo đã cũ",
};

const SOURCE_LABEL: Record<EvidenceItem["verification_status"], string> = {
  observed_not_independently_verified: "Thấy trong nội dung bạn gửi, chưa xác minh độc lập",
  verified_by_api: "Kết quả từ nguồn tra cứu",
  official_source: "Nguồn chính thức",
  draft_knowledge: "Bản nháp của TuTin, chưa kiểm duyệt",
  unverified: "Chưa xác minh",
};

const hhmm = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const ddmm = (iso: string) => iso.split("-").reverse().join("/");

function Refs({ ids, order }: { ids: string[]; order: Map<string, number> }) {
  const nums = [...new Set(ids.map((id) => order.get(id)).filter((n): n is number => n !== undefined))];
  if (!nums.length) return null;
  return (
    <span className="whitespace-nowrap">
      {nums.map((n) => (
        <a key={n} href={`#bang-chung-${n}`} aria-label={`Bằng chứng ${n}`} className="ml-1 inline-flex min-w-6 items-center justify-center rounded-md bg-paper px-1.5 align-[0.1em] text-sm font-semibold text-ink-2 ring-1 ring-line transition-colors hover:bg-brand-soft hover:text-brand-ink">
          {n}
        </a>
      ))}
    </span>
  );
}

function Section({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-line first:border-t-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left text-lg font-bold text-ink">
        {title}
        <IconChevron className={`size-5 shrink-0 text-ink-3 transition-transform duration-200 ease-out ${open ? "rotate-90" : ""}`} />
      </button>
      {open && <div className="pb-5">{children}</div>}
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
  const [state, setState] = useState<{ phase: "idle" | "busy" | "done" | "error"; text?: string }>({ phase: "idle" });
  const send = async () => {
    const key = getFamilyKey();
    if (!key) return setState({ phase: "error", text: "Máy này chưa liên kết người thân." });
    setState({ phase: "busy" });
    try {
      const res = await fetch("/api/family/alert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner_key: key, check_id: checkId }) });
      const body = (await res.json().catch(() => ({}))) as { sent?: number; duplicate?: number; message?: string };
      if (!res.ok) return setState({ phase: "error", text: body.message ?? "Chưa gửi được, bạn thử lại nhé." });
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
      <p role="status" className="flex items-start gap-2 rounded-2xl border border-go-line bg-go-soft p-4 text-lg leading-relaxed text-go">
        <IconCheck className="mt-1 size-5 shrink-0" /> {state.text}
      </p>
    );
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={send} disabled={state.phase === "busy"} className={`${btn.outline} w-full`}>
        <IconUsers className="size-5" />
        {state.phase === "busy" ? "Đang gửi…" : label}
      </button>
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
  const pay = result.payment;
  const as = result.after_sales;
  const fam = result.family;
  const advice = result.actions.filter((a) => a.type === "advise" || a.type === "incident" || a.type === "verify_official");
  const alert = result.actions.find((a) => a.type === "alert_family");
  const calendar = result.actions.find((a) => a.type === "add_calendar");
  const urgent = result.risk_level === "high";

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
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "han-doi-tra.ics";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <p className="text-base font-medium text-ink-3">{result.task === "sau_mua" ? "Hỗ trợ sau mua" : result.task === "gia_dinh" ? "Kiểm giúp người thân" : result.task === "tong_hop" ? "Kiểm thanh toán và đơn hàng" : "Kiểm trước khi chuyển tiền"}</p>
        <p className="text-base text-ink-3">TuTin đã dùng: {result.agents.map((a) => AGENT_LABEL[a]).join(" · ")}</p>
      </header>

      {/* Phiếu kết luận */}
      <section aria-label="Kết luận" className={`${card} stamp overflow-hidden`}>
        <div className={`${ui.slip} px-5 pb-6 pt-5`}>
          <p className={`flex items-center gap-3 text-[1.625rem] font-extrabold leading-tight tracking-[-0.02em] ${ui.text}`}>
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${ui.badge}`}>
              <ui.icon className="size-6" />
            </span>
            {label}
          </p>
          <p className="mt-4 text-lg font-semibold leading-relaxed text-ink">{result.headline}</p>
          {result.verdict === "chua_thay_dau_hieu" && <p className="mt-2 text-base leading-relaxed text-ink-2">Chỉ nghĩa là TuTin chưa thấy tín hiệu đáng kể trong nội dung đã kiểm – không bảo đảm an toàn.</p>}
          {result.partial && <p className="mt-3 text-base text-ink-2">Một phần kiểm tra chưa xong, kết quả có thể chưa đầy đủ.</p>}
        </div>
        {(result.findings.length > 0 || (fam && urgent)) && (
          <div className="perforation px-5 pb-5 pt-5">
            {fam && urgent && (
              <div className="mb-5">
                <h2 className="text-lg font-bold text-ink">Làm ngay</h2>
                <ol className="mt-3 flex flex-col gap-3">
                  {fam.simple_steps.map((s, i) => (
                    <li key={i} className="flex gap-3 text-lg font-semibold leading-relaxed text-ink">
                      <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-base font-bold ${ui.badge}`}>{i + 1}</span>
                      <span className="min-w-0">{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {result.findings.length > 0 && (
              <>
                <h2 className="text-lg font-bold text-ink">{result.task === "sau_mua" ? "TuTin thấy" : "Dấu hiệu TuTin thấy"}</h2>
                <ul className="mt-3 flex flex-col gap-3">
                  {result.findings.slice(0, 6).map((f) => (
                    <li key={f.id} className="flex items-start gap-3 text-lg leading-relaxed text-ink">
                      <span className={`mt-1 shrink-0 rounded-md px-2 py-0.5 text-sm font-bold ${SEVERITY[f.severity].cls}`}>{SEVERITY[f.severity].label}</span>
                      <span className="min-w-0">
                        {f.text}
                        <Refs ids={f.evidence_ids} order={order} />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </section>

      {/* Kiểm món hàng (Shopping Agent) */}
      {result.product && (
        <section className={`${cardFlat} flex flex-col gap-2 p-5`}>
          <p className="text-base font-medium text-ink-3">Món hàng trong tin nhắn</p>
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
      {as && (as.differences.length > 0 || as.complaint_draft) && (
        <section className={`${cardFlat} flex flex-col gap-4 p-5`}>
          {as.differences.length > 0 && (
            <div>
              <h2 className="text-lg font-bold text-ink">Đặt và nhận khác nhau</h2>
              <table className="mt-3 w-full text-left text-lg">
                <thead>
                  <tr className="text-base text-ink-3">
                    <th className="pb-2 font-semibold"> </th>
                    <th className="pb-2 font-semibold">Đã đặt</th>
                    <th className="pb-2 font-semibold">Nhận được</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {as.differences.map((d) => (
                    <tr key={d.attribute}>
                      <td className="py-2 pr-3 font-semibold text-ink-2">{d.attribute}</td>
                      <td className="py-2 pr-3 text-ink">{d.ordered}</td>
                      <td className="py-2 font-bold text-stop">
                        {d.received}
                        <Refs ids={d.evidence_ids} order={order} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <h2 className="text-lg font-bold text-ink">Bằng chứng nên có</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {as.checklist.map((c) => (
                <li key={c.item} className="flex items-start gap-3 text-lg leading-snug text-ink">
                  <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${c.have ? "bg-go text-white" : "border-2 border-line-strong"}`}>{c.have && <IconCheck className="size-4" />}</span>
                  <span className={c.have ? "" : "text-ink-2"}>
                    {c.item}
                    {!c.have && <span className="sr-only"> (chưa có)</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {as.deadline && (
            <div className="flex flex-col gap-2 rounded-xl bg-paper p-4 ring-1 ring-line">
              <p className="text-lg font-bold text-ink">Hạn đổi trả: {ddmm(as.deadline.date)}</p>
              <p className="text-base leading-relaxed text-ink-2">Tính theo {as.deadline.basis}. Hạn chính xác xem trong trang đơn hàng.</p>
              {calendar && (
                <button type="button" onClick={downloadIcs} className={`${btn.secondary} self-start min-h-12 px-4 text-base`}>
                  <IconCalendar className="size-5" /> Thêm nhắc hạn vào lịch
                </button>
              )}
            </div>
          )}
          {as.complaint_draft && (
            <div className="flex flex-col gap-3">
              <h2 className="text-lg font-bold text-ink">Bản nháp khiếu nại</h2>
              <p className="text-base leading-relaxed text-ink-2">TuTin soạn từ những gì bạn kể. Đọc lại, điền mã đơn, rồi dán vào mục trả hàng của ứng dụng – TuTin không tự gửi.</p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-paper p-4 font-sans text-base leading-relaxed text-ink ring-1 ring-line">{as.complaint_draft}</pre>
              <CopyButton text={as.complaint_draft} label="Chép bản nháp khiếu nại" done="Đã chép, dán vào ứng dụng nhé" />
            </div>
          )}
        </section>
      )}

      {/* Nên làm */}
      {advice.length > 0 && (
        <section className={`${cardFlat} flex flex-col gap-3 p-5`}>
          <h2 className="text-lg font-bold text-ink">Nên làm</h2>
          <ul className="flex flex-col gap-4">
            {advice.slice(0, 4).map((a, i) => (
              <li key={i} className="flex flex-col gap-0.5">
                <p className={`text-lg font-bold leading-snug ${a.type === "incident" ? "text-stop" : "text-ink"}`}>{a.label}</p>
                {a.text && <p className="text-lg leading-relaxed text-ink-2">{a.text}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Hành động */}
      <div className="flex flex-col gap-3">
        <button type="button" onClick={share} className={`${urgent ? btn.danger : btn.primary} w-full`}>
          <IconShare className="size-5" />
          {shared ? "Đã sao chép, dán vào Zalo nhé" : "Gửi người thân xem"}
        </button>
        <p className="-mt-1 text-center text-base text-ink-3">Link đã che số tài khoản, số điện thoại và mã bí mật.</p>
        {!readOnly && alert && checkId && <FamilyAlert checkId={checkId} label={alert.label} />}
      </div>

      {/* Chi tiết */}
      <div className={`${cardFlat} px-5`}>
        {pay && (pay.bank || pay.account_masked || pay.urls.length > 0) && (
          <Section title="Người nhận tiền và link" defaultOpen={urgent}>
            <dl className="flex flex-col gap-3 text-lg">
              {pay.bank && (
                <div>
                  <dt className="text-base text-ink-3">Ngân hàng</dt>
                  <dd className="font-semibold text-ink">{pay.bank.short_name ? `${pay.bank.short_name} – ${pay.bank.name}` : pay.bank.name}</dd>
                </div>
              )}
              {pay.account_masked && (
                <div>
                  <dt className="text-base text-ink-3">Số tài khoản</dt>
                  <dd className="font-semibold tabular-nums text-ink">{pay.account_masked}</dd>
                </div>
              )}
              {pay.qr_name && (
                <div>
                  <dt className="text-base text-ink-3">Tên in trong mã QR</dt>
                  <dd className="font-semibold text-ink">{pay.qr_name}</dd>
                </div>
              )}
              {pay.amount_vnd && (
                <div>
                  <dt className="text-base text-ink-3">Số tiền trong mã QR</dt>
                  <dd className="font-semibold tabular-nums text-ink">{vnd(pay.amount_vnd)}</dd>
                </div>
              )}
              {pay.account_masked && (
                <>
                  <div>
                    <dt className="text-base text-ink-3">Tên chủ tài khoản</dt>
                    <dd className="text-ink">{LOOKUP_TEXT[pay.lookup_status]}{pay.lookup_status === "LOOKUP_OK" && pay.name_match !== "unknown" ? (pay.name_match === "true" ? " – khớp" : " – không khớp") : ""}</dd>
                  </div>
                  <div>
                    <dt className="text-base text-ink-3">Danh sách cảnh báo</dt>
                    <dd className="text-ink">{INDICATOR_TEXT[pay.indicator_status]}</dd>
                  </div>
                </>
              )}
              {pay.urls.map((u) => (
                <div key={u.host}>
                  <dt className="text-base text-ink-3">Link {u.host}</dt>
                  <dd className="text-ink">{u.notes.length ? u.notes.join("; ") : "Không thấy dấu hiệu ở tên miền"} · {INDICATOR_TEXT[u.status].replace("danh sách cảnh báo", "danh sách trang nguy hiểm")}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        {result.missing_information.length > 0 && (
          <Section title="TuTin chưa xác minh được" defaultOpen={!urgent}>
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
                  <Refs ids={p.evidence_ids} order={order} />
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

        <Section title={`Bằng chứng và nguồn (${result.evidence.length})`}>
          <ol className="flex flex-col gap-4">
            {result.evidence.map((e, i) => (
              <li key={e.id} id={`bang-chung-${i + 1}`} className="flex gap-3 text-base leading-relaxed">
                <span className="mt-0.5 inline-flex min-w-6 shrink-0 items-center justify-center rounded-md bg-paper px-1.5 text-sm font-semibold text-ink-2 ring-1 ring-line">{i + 1}</span>
                <span className="min-w-0">
                  {e.url ? (
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                      {e.label} <IconExternal className="inline size-4" />
                    </a>
                  ) : (
                    <span className="font-semibold text-ink">{e.label}</span>
                  )}
                  {e.excerpt && <span className="mt-1 block rounded-lg bg-paper px-3 py-2 text-ink ring-1 ring-line">“{e.excerpt}”</span>}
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

      <p className="text-sm leading-6 text-ink-3">
        Kết quả mang tính tham khảo, kiểm lúc {hhmm(result.checked_at)}. TuTin không chuyển tiền, không chặn giao dịch và không kết luận ai phạm tội – chỉ nêu dấu hiệu có bằng chứng.
        {result.uses_draft_knowledge ? " Một số hướng dẫn lấy từ kho kịch bản / chính sách TuTin đang soạn, chưa kiểm duyệt nguồn chính thức." : ""}
      </p>
    </article>
  );
}
