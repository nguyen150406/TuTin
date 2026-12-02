"use client";

import { Bot, Database, Loader2, RotateCcw, Send, Sparkles, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "./api";
import { ChannelChip, dec, StockBadge, vnd } from "./ui";

// Trợ lý AI người bán (giao diện theo TrustMart): hỏi bằng lời, agent tra số liệu shop bằng công cụ rồi trả lời.
// Hội thoại giữ trong sessionStorage của trình duyệt (theo tài khoản), gửi kèm 10 lượt gần nhất.

type Card = { type: "kenh" | "kho" | "san_pham" | "chan_doan"; title: string; data: any };
type Msg = { role: "user" | "assistant"; content: string; mode?: "ai" | "tu_dong"; used?: string[]; cards?: Card[] };

export const SUGGESTIONS = [
  "Tháng này shop bán thế nào trên từng sàn? Sàn nào đang tăng, sàn nào giảm?",
  "Những sản phẩm nào sắp hết hàng, cần nhập bao nhiêu để bán đủ 1 tháng?",
  "Vì sao doanh thu 30 ngày qua thay đổi? Nên tập trung vào đâu?",
  "Bán trên sàn nào thì lời nhất sau khi trừ phí?",
  "Sản phẩm nào bị trả hàng nhiều, trên sàn nào?",
  "Quạt mini đang bán thế nào trên các sàn?",
];

export function SellerAssistant({ accountId, initialPrompt, clearPrompt }: { accountId: string; initialPrompt?: string | null; clearPrompt: () => void }) {
  const key = `tutin-ban-hang-chat:${accountId}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  useEffect(() => {
    try {
      setMsgs(JSON.parse(sessionStorage.getItem(key) || "[]"));
    } catch {
      /* bỏ qua */
    }
  }, [key]);
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(msgs.slice(-30)));
    } catch {
      /* đầy bộ nhớ */
    }
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, key]);

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setErr(null);
    setQ("");
    const history = msgs.slice(-10).map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));
    setMsgs((m) => [...m, { role: "user", content: message }]);
    setBusy(true);
    try {
      const r = await api<{ text: string; mode: "ai" | "tu_dong"; used: string[]; cards: Card[] }>("/tro-ly", { body: { message, history } });
      setMsgs((m) => [...m, { role: "assistant", content: r.text, mode: r.mode, used: r.used, cards: r.cards }]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true;
      clearPrompt();
      void ask(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(q);
  };

  return (
    <section className="card flex min-h-[560px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
            <Bot size={22} aria-hidden />
          </span>
          <div>
            <h2 className="font-bold">Trợ lý AI người bán</h2>
            <p className="text-xs text-ink-soft">Tra số liệu của shop trên mọi sàn rồi mới trả lời · Gemini</p>
          </div>
        </div>
        {msgs.length > 0 && (
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setMsgs([])}>
            <RotateCcw size={13} aria-hidden /> Cuộc trò chuyện mới
          </button>
        )}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto bg-cream/60 p-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="mx-auto max-w-2xl py-6 text-center">
            <span className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-3xl bg-brand-soft text-brand">
              <Sparkles size={26} aria-hidden />
            </span>
            <p className="font-bold">Hỏi bất cứ điều gì về việc bán hàng của shop</p>
            <p className="mt-1 text-sm text-ink-soft">Trợ lý đọc doanh thu, phí, tồn kho của từng sàn rồi gợi ý việc nên làm.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="rounded-2xl border border-line bg-white p-3 text-left text-sm text-ink hover:border-brand/40 hover:text-brand" onClick={() => void ask(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <Bubble key={i} m={m} />
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Loader2 size={16} className="animate-spin" aria-hidden /> Trợ lý đang tra số liệu của shop…
          </div>
        )}
        {err && (
          <p className="text-sm text-danger" role="alert">
            {err}
          </p>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-line bg-white p-3">
        <label htmlFor="bh-ask" className="sr-only">
          Câu hỏi cho trợ lý
        </label>
        <textarea
          id="bh-ask"
          rows={1}
          className="input max-h-40 min-h-11 resize-y"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask(q);
            }
          }}
          placeholder="VD: Tuần sau nên nhập thêm gì? Sàn nào thu phí cao nhất?"
          maxLength={1500}
        />
        <button className="btn-primary shrink-0" disabled={busy || !q.trim()} aria-label="Gửi câu hỏi">
          <Send size={16} aria-hidden /> Hỏi
        </button>
      </form>
    </section>
  );
}

function Bubble({ m }: { m: Msg }) {
  if (m.role === "user")
    return (
      <div className="flex justify-end gap-2">
        <p className="max-w-[80%] rounded-2xl rounded-tr-md bg-brand px-4 py-2.5 text-sm whitespace-pre-wrap text-white">{m.content}</p>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-ink-soft shadow-sm">
          <UserRound size={15} aria-hidden />
        </span>
      </div>
    );
  return (
    <div className="flex gap-2">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
        <Bot size={15} aria-hidden />
      </span>
      <div className="min-w-0 max-w-[88%] space-y-2">
        {m.used && m.used.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-mute">
            <Database size={12} aria-hidden /> Đã tra cứu:
            {m.used.map((u) => (
              <span key={u} className="chip border border-line bg-white !py-0.5 font-medium text-ink-soft">
                {u}
              </span>
            ))}
          </p>
        )}
        <div className="prose-chat prose-seller rounded-2xl rounded-tl-md bg-white px-4 py-3 text-sm leading-relaxed shadow-sm">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
          {m.mode === "tu_dong" && <p className="mt-2 text-xs text-warn">Chế độ tự động (AI tạm không dùng được).</p>}
        </div>
        {m.cards?.map((c, i) => (
          <DataCard key={i} c={c} />
        ))}
      </div>
    </div>
  );
}

function DataCard({ c }: { c: Card }) {
  if (c.type === "kho" && c.data.length)
    return (
      <details className="card overflow-hidden text-xs" open>
        <summary className="cursor-pointer px-4 py-2.5 font-semibold">{c.title}</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead className="bg-cream text-ink-mute">
              <tr>
                <th className="p-2">Sản phẩm</th>
                <th className="p-2">Tình trạng</th>
                <th className="p-2 text-right">Tồn</th>
                <th className="p-2 text-right">Bán/ngày</th>
                <th className="p-2">Sàn chính</th>
                <th className="p-2 text-right">Cần nhập</th>
                <th className="p-2 text-right">Vốn</th>
              </tr>
            </thead>
            <tbody>
              {c.data.map((i: any) => (
                <tr key={i.sku} className="border-t border-line">
                  <td className="p-2 font-semibold">{i.name}</td>
                  <td className="p-2">
                    <StockBadge status={i.status} label={i.status_label} />
                  </td>
                  <td className="p-2 text-right tabular-nums">{i.stock}</td>
                  <td className="p-2 text-right tabular-nums">{dec(i.velocity_per_day)}</td>
                  <td className="p-2">{i.main_channel?.name ?? "—"}</td>
                  <td className="p-2 text-right font-bold tabular-nums">{i.reorder_qty || "—"}</td>
                  <td className="p-2 text-right tabular-nums">{i.reorder_cost_vnd ? vnd(i.reorder_cost_vnd) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    );
  if (c.type === "kenh" && c.data.length)
    return (
      <details className="card overflow-hidden text-xs">
        <summary className="cursor-pointer px-4 py-2.5 font-semibold">{c.title}</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead className="bg-cream text-ink-mute">
              <tr>
                <th className="p-2">Sàn</th>
                <th className="p-2 text-right">Doanh thu</th>
                <th className="p-2 text-right">Phí</th>
                <th className="p-2 text-right">Thực nhận</th>
                <th className="p-2 text-right">Lãi gộp</th>
              </tr>
            </thead>
            <tbody>
              {c.data.map((x: any) => (
                <tr key={x.channel} className="border-t border-line">
                  <td className="p-2">
                    <ChannelChip channel={x.channel} name={x.name} />
                  </td>
                  <td className="p-2 text-right tabular-nums">{vnd(x.revenue_vnd)}</td>
                  <td className="p-2 text-right tabular-nums">
                    {vnd(x.fees_vnd)} <span className="text-ink-mute">({dec(x.fee_rate_pct)}%)</span>
                  </td>
                  <td className="p-2 text-right tabular-nums">{vnd(x.net_vnd)}</td>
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
