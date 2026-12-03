"use client";

import { Bot, CheckCircle2, Database, FileSpreadsheet, ImagePlus, Loader2, PanelRightClose, Paperclip, RotateCcw, Send, UserRound, X } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatCard } from "@/lib/ban-hang/api-types";
import { ActionCardView, isActionCard } from "./agent-cards";
import { api, uploadTooBig } from "./api";
import { shrink } from "./listing";
import { ChannelChip, dec, ScrollHint, StockBadge, vnd } from "./ui";

// Trợ lý AI người bán (giao diện theo TrustMart) – agent nhận LỆNH: người bán gõ việc cần làm (kèm ảnh sản phẩm hoặc file
// CSV/Excel từ sàn), agent tự tra số liệu, soạn và lưu niêm yết, sửa giá – tồn kho, làm video, nhập file, xuất file
// đăng hàng loạt, soạn thư khiếu nại… rồi báo lại kèm thẻ kết quả (có nút hoàn tác cho thay đổi dữ liệu).
// Hội thoại giữ trong sessionStorage của trình duyệt (theo tài khoản), gửi kèm 10 lượt gần nhất.
// Hiện thành khung cố định bên phải mọi trang (màn hẹp: ngăn kéo trượt ra); các trang giao việc qua `handle.run`.

/** run(text, send): send = gửi ngay; không thì chỉ điền vào ô lệnh (việc cần kèm ảnh/file hoặc sửa tên trước khi gửi). */
export type AssistantHandle = { run: (text: string, send: boolean) => void };

type Card = ChatCard & { undone?: boolean };
type AttView = { kind: "image" | "file"; name: string; thumb?: string };
type Msg = { role: "user" | "assistant"; content: string; mode?: "ai" | "tu_dong"; used?: string[]; done?: string[]; cards?: Card[]; atts?: AttView[]; fresh?: boolean };
type Att = { kind: "image"; name: string; mimeType: "image/jpeg"; data: string; thumb: string } | { kind: "file"; name: string; content: string; encoding: "text" | "base64" };
type Reply = { text: string; mode: "ai" | "tu_dong"; used: string[]; done: string[]; cards: Card[]; changed: boolean };

/** Gợi ý: `fill` = chỉ điền vào ô lệnh (cần gửi kèm ảnh/file hoặc sửa tên sản phẩm trước khi gửi). */
export const SUGGESTIONS: { text: string; fill?: boolean }[] = [
  { text: "Đăng sản phẩm trong ảnh lên Shopee và TikTok, giá 189k, tồn 50, rồi làm video 15 giây vui nhộn", fill: true },
  { text: "Tháng này shop bán thế nào trên từng sàn? Sàn nào đang tăng, sàn nào giảm?" },
  { text: "Món nào sắp hết hàng, cần nhập bao nhiêu để bán đủ 1 tháng?" },
  { text: "So sánh giá nhập các nhà cung cấp: món sắp hết nên nhập ở đâu, tiết kiệm được bao nhiêu?" },
  { text: "Vừa nhập về 50 cái [tên sản phẩm], cộng vào tồn kho giúp mình", fill: true },
  { text: "Sàn nào đang trả thiếu tiền cho shop? Soạn thư khiếu nại luôn" },
  { text: "Làm video TikTok 15 giây sang trọng cho sản phẩm bán chạy nhất" },
  { text: "Xuất file đăng hàng loạt Shopee cho mọi sản phẩm đã soạn" },
  { text: "Vì sao doanh thu 30 ngày qua thay đổi? Nên tập trung vào đâu?" },
];

const toBase64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Bản nháp niêm yết chưa lưu gần nhất (để "lưu đi", "làm video cho nó" ở lượt sau vẫn chạy). */
function pendingDraft(msgs: Msg[]) {
  for (const m of msgs.slice(-6).reverse()) {
    for (const c of [...(m.cards ?? [])].reverse()) {
      if (c.type === "thay_doi" && c.data.saved_listing) return null;
      if (c.type === "niem_yet") return c.data.saved ? null : { draft: c.data.draft, image: c.data.image };
    }
  }
  return null;
}

/** Lưu hội thoại; đầy bộ nhớ → bỏ ảnh/video nặng trong thẻ rồi thử lại. */
function persist(key: string, msgs: Msg[]) {
  const plain = msgs.slice(-30).map((m) => ({ ...m, fresh: undefined }));
  try {
    sessionStorage.setItem(key, JSON.stringify(plain));
  } catch {
    const light = plain.map((m) => ({
      ...m,
      atts: m.atts?.map((a) => ({ ...a, thumb: undefined })),
      cards: m.cards?.map((c) => (c.type === "video" ? { ...c, data: { ...c.data, photos: [] } } : c.type === "niem_yet" ? { ...c, data: { ...c.data, image: null } } : c)),
    }));
    try {
      sessionStorage.setItem(key, JSON.stringify(light));
    } catch {
      /* vẫn đầy – bỏ qua */
    }
  }
}

export function SellerAssistant({ accountId, shopName, page, handle, onChanged, goTab, onClose }: { accountId: string; shopName: string; page?: string; handle?: Ref<AssistantHandle>; onChanged: () => void; goTab: (tab: "listing") => void; onClose?: () => void }) {
  const key = `tutin-ban-hang-chat:${accountId}`;
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  });
  const [q, setQ] = useState("");
  const [atts, setAtts] = useState<Att[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const textIn = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    persist(key, msgs);
    // cuộn trong khung chat, không kéo cả trang. Chưa có tin nhắn → giữ ở đầu (lời chào + gợi ý), khỏi bị cắt chữ phía trên.
    list.current?.scrollTo({ top: msgs.length ? list.current.scrollHeight : 0, behavior: "smooth" });
  }, [msgs, busy, key]);

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    setErr(null);
    const add: Att[] = [];
    for (const f of Array.from(list).slice(0, 6)) {
      try {
        if (/^image\/(jpeg|png|webp)$/.test(f.type)) {
          const big = await shrink(f, 1024, 0.85);
          add.push({ kind: "image", name: f.name, mimeType: "image/jpeg", data: big.slice(big.indexOf(",") + 1), thumb: await shrink(f, 160, 0.7) });
        } else if (/\.(csv|txt|xlsx|xls)$/i.test(f.name)) {
          const big = uploadTooBig(f);
          if (big) {
            setErr(big);
            continue;
          }
          add.push(/\.(csv|txt)$/i.test(f.name) ? { kind: "file", name: f.name, content: await f.text(), encoding: "text" } : { kind: "file", name: f.name, content: toBase64(await f.arrayBuffer()), encoding: "base64" });
        } else setErr(`Chưa đọc được ${f.name} – gửi ảnh (JPG, PNG, WEBP) hoặc file CSV / Excel.`);
      } catch {
        setErr(`Không đọc được ${f.name}.`);
      }
    }
    setAtts((a) => [...a, ...add].slice(0, 6));
  };

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setErr(null);
    setQ("");
    const sent = atts;
    setAtts([]);
    const history = msgs.slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));
    const pending = pendingDraft(msgs);
    setMsgs((m) => [...m, { role: "user", content: message, atts: sent.map((a) => ({ kind: a.kind, name: a.name, thumb: a.kind === "image" ? a.thumb : undefined })) }]);
    setBusy(true);
    try {
      const attachments = sent.map((a) => (a.kind === "image" ? { kind: a.kind, name: a.name, mimeType: a.mimeType, data: a.data } : a));
      const r = await api<Reply>("/tro-ly", { body: { message, history, attachments, pending_draft: pending, page } });
      setMsgs((m) => [...m, { role: "assistant", content: r.text, mode: r.mode, used: r.used, done: r.done, cards: r.cards, fresh: true }]);
      if (r.changed) onChanged();
    } catch (e) {
      setErr((e as Error).message);
      setAtts(sent); // gửi lỗi → giữ lại tệp để gửi lại
    } finally {
      setBusy(false);
    }
  };
  useImperativeHandle(handle, () => ({
    run: (text, send) => {
      if (send) return void ask(text);
      setQ(text);
      requestAnimationFrame(() => textIn.current?.focus()); // ngăn kéo vừa mở mới focus được
    },
  }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(q);
  };
  const markUndone = (mi: number, ci: number) => setMsgs((all) => all.map((m, i) => (i !== mi ? m : { ...m, cards: m.cards?.map((c, k) => (k === ci ? { ...c, undone: true } : c)) })));

  return (
    <section
      className="card flex h-full min-h-0 flex-col overflow-hidden max-sm:rounded-none max-sm:shadow-none"
      aria-label="Trợ lý AI người bán"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex items-center gap-3 border-b border-line px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
          <Bot size={20} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-bold">
            Trợ lý AI
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-trust-dark">
              <span className="h-1.5 w-1.5 rounded-full bg-trust" aria-hidden /> sẵn sàng
            </span>
          </h2>
          <p className="truncate text-xs text-ink-soft">{page ? `Đang xem: ${page}` : "Giao việc bằng lời, trợ lý tự làm"}</p>
        </div>
        {msgs.length > 0 && (
          <button type="button" className="btn-ghost h-10 w-10 shrink-0 !p-0" onClick={() => setMsgs([])} aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới">
            <RotateCcw size={16} aria-hidden />
          </button>
        )}
        {onClose && (
          <button type="button" className="btn-ghost h-10 w-10 shrink-0 !p-0" onClick={onClose} aria-label="Đóng trợ lý" title="Đóng trợ lý (Esc)">
            <X size={18} className="xl:hidden" aria-hidden />
            <PanelRightClose size={16} className="hidden xl:block" aria-hidden />
          </button>
        )}
      </div>
      <div ref={list} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-cream/60 p-3 sm:p-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="py-2">
            <p className="font-bold">Giao việc bằng lời, trợ lý tự làm</p>
            <p className="mt-1 text-sm text-ink-soft">Trợ lý tự tra số liệu của shop, đăng sản phẩm, sửa giá và tồn kho, làm video, nhập file, soạn thư khiếu nại. Thay đổi nào cũng có nút hoàn tác. Kéo ảnh sản phẩm hoặc file từ sàn thả vào khung này.</p>
            <p className="mt-4 mb-2 text-xs font-semibold text-ink-mute uppercase">Thử giao một việc</p>
            <div className="grid gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  className="rounded-xl border border-line bg-white px-3 py-2.5 text-left text-sm text-ink hover:border-brand/40 hover:text-brand"
                  onClick={() => {
                    if (!s.fill) return void ask(s.text);
                    setQ(s.text);
                    textIn.current?.focus();
                  }}
                >
                  {s.text}
                  {s.fill && <span className="mt-1 block text-xs text-ink-mute">Điền vào ô lệnh – gửi kèm ảnh / sửa tên rồi bấm Gửi</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <Bubble key={i} m={m} shopName={shopName} onUndone={(ci) => markUndone(i, ci)} onChanged={onChanged} goTab={goTab} />
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden /> Trợ lý đang làm việc… (việc nhiều bước như đăng sản phẩm + video có thể mất khoảng 1 phút)
          </div>
        )}
        {err && (
          <p className="text-sm text-danger" role="alert">
            {err}
          </p>
        )}
      </div>
      <form onSubmit={submit} className="border-t border-line bg-white px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {atts.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {atts.map((a, i) => (
              <span key={i} className="relative">
                {a.kind === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.thumb} alt={a.name} className="h-14 w-14 rounded-xl object-cover" />
                ) : (
                  <span className="chip h-14 border border-line bg-cream text-xs">
                    <FileSpreadsheet size={14} aria-hidden /> {a.name.slice(0, 28)}
                  </span>
                )}
                <button type="button" className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-ink-soft shadow" aria-label={`Bỏ ${a.name}`} onClick={() => setAtts(atts.filter((_, k) => k !== i))}>
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <button type="button" className="btn-ghost shrink-0 !px-3" onClick={() => fileIn.current?.click()} aria-label="Gửi kèm ảnh hoặc file" title="Gửi kèm ảnh sản phẩm hoặc file CSV / Excel từ sàn">
            {atts.length ? <Paperclip size={16} aria-hidden /> : <ImagePlus size={16} aria-hidden />}
          </button>
          <input ref={fileIn} type="file" multiple accept="image/jpeg,image/png,image/webp,.csv,.txt,.xlsx,.xls" className="sr-only" onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
          <label htmlFor="bh-ask" className="sr-only">
            Lệnh hoặc câu hỏi cho trợ lý
          </label>
          <textarea
            id="bh-ask"
            ref={textIn}
            rows={1}
            className="input max-h-40 min-h-11 resize-none [field-sizing:content]"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault();
                void addFiles(e.clipboardData.files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(q);
              }
            }}
            placeholder="Giao việc hoặc hỏi trợ lý…"
            maxLength={1500}
          />
          <button className="btn-primary shrink-0 !px-3.5" disabled={busy || !q.trim()} aria-label="Gửi lệnh">
            <Send size={16} aria-hidden />
          </button>
        </div>
        <p className="mt-1.5 text-xs text-ink-mute">Lệnh, ảnh và file đính kèm được gửi cho Google Gemini để trả lời; tên, số điện thoại, địa chỉ người mua trong file được ẩn.</p>
      </form>
    </section>
  );
}

function Bubble({ m, shopName, onUndone, onChanged, goTab }: { m: Msg; shopName: string; onUndone: (cardIndex: number) => void; onChanged: () => void; goTab: (tab: "listing") => void }) {
  if (m.role === "user")
    return (
      <div className="flex justify-end gap-2">
        <div className="flex max-w-[85%] flex-col items-end gap-1.5 sm:max-w-[80%]">
          {m.atts && m.atts.length > 0 && (
            <div className="flex flex-wrap justify-end gap-1.5">
              {m.atts.map((a, i) =>
                a.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={a.thumb} alt={a.name} className="h-16 w-16 rounded-xl object-cover" />
                ) : (
                  <span key={i} className="chip border border-line bg-white text-xs text-ink-soft">
                    {a.kind === "image" ? <ImagePlus size={13} aria-hidden /> : <FileSpreadsheet size={13} aria-hidden />} {a.name.slice(0, 32)}
                  </span>
                ),
              )}
            </div>
          )}
          <p className="rounded-2xl rounded-tr-md bg-brand px-4 py-2.5 text-sm whitespace-pre-wrap text-white">{m.content}</p>
        </div>
        <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-ink-soft shadow-sm sm:grid">
          <UserRound size={15} aria-hidden />
        </span>
      </div>
    );
  const reads = (m.used ?? []).filter((u) => !(m.done ?? []).includes(u));
  return (
    <div className="flex gap-2">
      <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white sm:grid">
        <Bot size={15} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-2 sm:max-w-[88%] sm:flex-none">
        {m.done && m.done.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-mute">
            <CheckCircle2 size={12} className="text-trust-dark" aria-hidden /> Đã làm:
            {m.done.map((u, i) => (
              <span key={`${u}${i}`} className="chip border border-trust/30 bg-trust-soft !py-0.5 font-medium text-trust-dark">
                {u}
              </span>
            ))}
          </p>
        )}
        {reads.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-mute">
            <Database size={12} aria-hidden /> Đã tra cứu:
            {reads.map((u, i) => (
              <span key={`${u}${i}`} className="chip border border-line bg-white !py-0.5 font-medium text-ink-soft">
                {u}
              </span>
            ))}
          </p>
        )}
        <div className="prose-chat prose-seller rounded-2xl rounded-tl-md bg-white px-3.5 py-3 text-sm leading-relaxed shadow-sm sm:px-4">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
          {m.mode === "tu_dong" && <p className="mt-2 text-xs text-warn">Chế độ tự động (AI tạm không dùng được).</p>}
        </div>
        {m.cards?.map((c, i) => (isActionCard(c) ? <ActionCardView key={i} c={c} fresh={m.fresh} shopName={shopName} onUndone={() => onUndone(i)} onChanged={onChanged} goTab={goTab} /> : <DataCard key={i} c={c} />))}
      </div>
    </div>
  );
}

function DataCard({ c }: { c: Card }) {
  if (c.type === "kho" && c.data.length)
    return (
      <details className="card overflow-hidden text-xs" open>
        <summary className="cursor-pointer px-4 py-2.5 font-semibold">{c.title}</summary>
        <div className="relative overflow-x-auto">
          <ScrollHint pad="px-2" />
          <table className="w-full text-left">
            <thead className="bg-cream text-ink-mute">
              <tr>
                <th className="p-2">Sản phẩm</th>
                <th className="p-2 text-right">Tồn</th>
                <th className="p-2 text-right">Cần nhập</th>
              </tr>
            </thead>
            <tbody>
              {c.data.map((i) => (
                <tr key={i.sku} className="border-t border-line align-top">
                  <td className="p-2">
                    <b>{i.name}</b>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-ink-mute">
                      <StockBadge status={i.status} label={i.status_label} /> bán {dec(i.velocity_per_day)}/ngày{i.main_channel ? ` · ${i.main_channel.name}` : ""}
                    </span>
                  </td>
                  <td className="p-2 text-right tabular-nums">{i.stock}</td>
                  <td className="p-2 text-right tabular-nums">
                    <b>{i.reorder_qty || "—"}</b>
                    {i.reorder_cost_vnd ? <span className="block text-ink-mute">{vnd(i.reorder_cost_vnd)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    );
  if (c.type === "nguon_hang" && c.data.products.length)
    return (
      <details className="card overflow-hidden text-xs" open>
        <summary className="cursor-pointer px-4 py-2.5 font-semibold">
          {c.title}
          {c.data.total_monthly_saving_vnd > 0 && <span className="ml-2 font-bold text-trust-dark">tiết kiệm ~{vnd(c.data.total_monthly_saving_vnd)}/tháng</span>}
        </summary>
        <ul className="divide-y divide-line border-t border-line">
          {c.data.products.map((p) => (
            <li key={p.sku} className="px-4 py-2.5">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <b>{p.name}</b>
                <span className="text-ink-mute">
                  tồn {p.stock}
                  {p.days_of_cover != null ? ` · đủ ${p.days_of_cover} ngày` : ""} · cần {p.need_qty}
                </span>
              </p>
              <div className="mt-1.5 grid gap-1">
                {p.options.map((o, i) => (
                  <div key={o.supplier} className={`flex items-center gap-2 rounded-lg px-2 py-1 ${i === 0 ? "bg-trust-soft" : "bg-cream/70"}`}>
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {o.supplier}
                      {o.supplier === p.current && <span className="ml-1 font-normal text-ink-mute">(đang lấy)</span>}
                    </span>
                    <span className="text-ink-mute tabular-nums">
                      vỡ {dec(o.defect_pct)}%{o.defect_actual ? "*" : ""} · {dec(o.lead_days)} ngày
                    </span>
                    <b className="w-[76px] text-right tabular-nums">{vnd(o.effective_vnd)}</b>
                  </div>
                ))}
              </div>
              {p.split && <p className="mt-1 text-warn">{p.split}</p>}
              {p.monthly_saving_vnd > 0 && <p className="mt-1 font-semibold text-trust-dark">Chuyển sang {p.best}: tiết kiệm ~{vnd(p.monthly_saving_vnd)}/tháng</p>}
            </li>
          ))}
        </ul>
        {c.data.plan.length > 0 && (
          <div className="border-t border-line bg-cream/60 px-4 py-2.5">
            <p className="font-semibold">Đợt nhập đề xuất</p>
            {c.data.plan.map((x) => (
              <p key={x.supplier} className="flex gap-2">
                <span className="min-w-0 flex-1 truncate">{x.supplier}</span>
                <span className="text-ink-mute tabular-nums">
                  {x.items} món · {x.units} cái
                </span>
                <b className="tabular-nums">{vnd(x.cash_vnd)}</b>
              </p>
            ))}
          </div>
        )}
        <p className="border-t border-line px-4 py-1.5 text-[11px] text-ink-mute">Giá thực / món bán được, gồm ship, hàng vỡ (* = theo thực tế các lần nhận), rủi ro đứt hàng khi giao chậm.</p>
      </details>
    );
  if (c.type === "kenh" && c.data.length)
    return (
      <details className="card overflow-hidden text-xs">
        <summary className="cursor-pointer px-4 py-2.5 font-semibold">{c.title}</summary>
        <div className="relative overflow-x-auto">
          <ScrollHint pad="px-2" />
          <table className="w-full text-left">
            <thead className="bg-cream text-ink-mute">
              <tr>
                <th className="p-2">Sàn</th>
                <th className="p-2 text-right">Doanh thu</th>
                <th className="p-2 text-right">Thực nhận</th>
                <th className="p-2 text-right">Lãi gộp</th>
              </tr>
            </thead>
            <tbody>
              {c.data.map((x) => (
                <tr key={x.channel} className="border-t border-line align-top">
                  <td className="p-2">
                    <ChannelChip channel={x.channel} name={x.name} />
                  </td>
                  <td className="p-2 text-right tabular-nums">{vnd(x.revenue_vnd)}</td>
                  <td className="p-2 text-right tabular-nums">
                    {vnd(x.net_vnd)}
                    <span className="block text-ink-mute">phí {dec(x.fee_rate_pct)}%</span>
                  </td>
                  <td className="p-2 text-right tabular-nums">{vnd(x.profit_vnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    );
  return null;
}
