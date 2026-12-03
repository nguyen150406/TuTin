"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantResponse, Block } from "@/lib/assistant/types";
import { ASK_EVENT, getAssistantContext, OPEN_EVENT, useAssistantContext, type AssistantContext } from "@/lib/ui/assistant-bus";
import { readBudget } from "@/lib/ui/budget";
import { readCart } from "@/lib/ui/cart";
import { chatState, clearChat, newId, patchMsg, pushMsg, setMemory, setOpen, useChat, type ChatMsg } from "@/lib/ui/chat";
import { getFamilyKey } from "@/lib/ui/family-key";
import { readProfile } from "@/lib/ui/profile";
import { IconLogo, IconRefresh, IconSend, IconX } from "../icons";
import { BlockView, UsageLine } from "./blocks";

// Trợ lý TuTin trong sàn: nút nổi ở mọi trang + khung chat (bên phải trên máy tính, toàn màn hình trên điện thoại).
// Biết người dùng đang xem gì (ngữ cảnh trang), gửi kèm giỏ / hồ sơ / ngân sách trên máy theo từng câu.

const STARTERS: Record<string, string[]> = {
  product: ["Mình nên lấy size nào?", "Món này có đáng mua không?", "So sánh với món tương tự", "Kiểm tra giá và độ tin cậy"],
  cart: ["Giỏ này dùng mã nào lợi nhất?", "Có món nào rẻ hơn mà vẫn tốt?", "Giỏ này có vượt ngân sách không?"],
  checkout: ["Giỏ này dùng mã nào lợi nhất?", "Giỏ này có vượt ngân sách không?"],
  order: ["Đơn này tới đâu rồi?", "Hàng giao sai, muốn trả", "Hủy đơn này"],
  orders: ["Đơn của tôi tới đâu rồi?", "Hàng giao sai, muốn trả", "Tháng này tôi tiêu bao nhiêu?"],
  budget: ["Tháng này tôi tiêu bao nhiêu?", "Đặt ngân sách 3 triệu mỗi tháng", "Soạn giỏ trong ngân sách còn lại"],
  default: ["Soạn giỏ đi cắm trại 2 người dưới 1,5 triệu", "Quà sinh nhật cho mẹ tầm 500k", "Tìm tai nghe bluetooth dưới 500k", "Shop bắt chuyển khoản trước có sao không?"],
};

function historyOf(msgs: ChatMsg[]) {
  return msgs
    .filter((m) => !m.pending && !m.error)
    .slice(-6)
    .map((m) => ({
      role: m.role,
      text: (m.role === "user" ? (m.text ?? "") : (m.blocks ?? []).filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map((b) => b.text).join(" ")).slice(0, 600),
    }))
    .filter((h) => h.text);
}

let sending = false;

export async function sendToTuTin(text: string, ctx: AssistantContext) {
  const msg = text.trim();
  if (!msg || sending) return;
  sending = true;
  const before = chatState();
  pushMsg({ id: newId(), role: "user", text: msg, at: Date.now() });
  const id = newId();
  pushMsg({ id, role: "assistant", pending: true, at: Date.now() });
  try {
    const res = await fetch("/api/tro-ly", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        buyer_key: getFamilyKey(true),
        message: msg.slice(0, 2000),
        history: historyOf(before.msgs),
        context: { page: ctx.page, product_id: ctx.product_id, order_id: ctx.order_id, query: ctx.query, cat: ctx.cat },
        cart: readCart().map((l) => ({ product_id: l.product_id, options: l.options, quantity: l.quantity, selected: l.selected })),
        profile: readProfile(),
        budget: readBudget(),
        memory: before.memory,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<AssistantResponse> & { message?: string };
    if (!res.ok || !data.blocks) throw new Error(data.message ?? "TuTin đang bận, bạn thử lại nhé");
    patchMsg(id, { pending: false, blocks: data.blocks, usage: data.usage });
    setMemory(data.memory, data.usage);
  } catch (e) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    patchMsg(id, { pending: false, error: offline ? "Mất mạng rồi, kết nối lại rồi gửi lại nhé." : e instanceof Error ? e.message : "Có lỗi, bạn thử lại nhé" });
  } finally {
    sending = false;
  }
}

function Thinking() {
  return (
    <div className="flex items-center gap-2 text-sm text-[#2b3f61]" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-2 animate-bounce rounded-full bg-[#4988c4] motion-reduce:animate-none" style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </span>
      TuTin đang xem…
    </div>
  );
}

function ContextChip({ ctx }: { ctx: AssistantContext }) {
  const label =
    ctx.page === "product"
      ? `Đang xem: ${ctx.title ?? "sản phẩm"}`
      : ctx.page === "cart"
        ? "Đang xem: giỏ hàng"
        : ctx.page === "checkout"
          ? "Đang thanh toán"
          : ctx.page === "order"
            ? `Đang xem: đơn ${ctx.order_id?.toUpperCase() ?? ""}`
            : ctx.page === "orders"
              ? "Đang xem: đơn mua"
              : ctx.page === "budget"
                ? "Đang xem: ngân sách"
                : undefined;
  if (!label) return null;
  return <p className="truncate rounded-full bg-white/12 px-3 py-1 text-sm font-semibold text-white/90">{label}</p>;
}

export function Assistant({ raised = false }: { raised?: boolean }) {
  const { open, msgs, stats } = useChat();
  const ctx = useAssistantContext();
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const send = useCallback((t: string) => {
    void sendToTuTin(t, getAssistantContext());
  }, []);

  useEffect(() => {
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      setOpen(true);
      if (text) void sendToTuTin(text, getAssistantContext());
    };
    const onOpen = () => setOpen(true);
    window.addEventListener(ASK_EVENT, onAsk);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener(ASK_EVENT, onAsk);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  // Cuộn xuống tin mới.
  const last = msgs.at(-1);
  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (!el) return;
    const lastEl = el.querySelector("[data-msg]:last-of-type") as HTMLElement | null;
    // offsetTop tính từ khung trợ lý (phần tử định vị gần nhất), trừ vị trí danh sách để ra đúng chỗ trong danh sách.
    if (last?.role === "assistant" && !last.pending && lastEl) el.scrollTo({ top: lastEl.offsetTop - el.offsetTop - 12, behavior: "smooth" });
    else el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [open, msgs.length, last?.pending, last?.role]);

  // Esc để đóng; khóa cuộn nền trên điện thoại khi mở toàn màn hình.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const mq = window.matchMedia("(max-width: 767px)");
    const prev = document.body.style.overflow;
    if (mq.matches) document.body.style.overflow = "hidden";
    if (!mq.matches) inputRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const submit = () => {
    if (!draft.trim()) return;
    send(draft);
    setDraft("");
  };

  const starters = STARTERS[ctx.page] ?? STARTERS.default;
  const busy = Boolean(last?.pending);

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`fixed right-4 z-30 hidden items-center gap-2 rounded-full bg-[#0f2854] py-2 pl-2 pr-5 text-base font-bold text-white shadow-[0_12px_30px_-10px_rgba(15,40,84,0.65)] transition-transform hover:-translate-y-0.5 md:flex bottom-6`}
        >
          <span className="flex size-10 items-center justify-center rounded-full bg-white/12">
            <IconLogo className="size-6 [--logo-check:#0f2854]" />
          </span>
          Hỏi TuTin
        </button>
      )}
      {!open && raised && (
        <button type="button" onClick={() => setOpen(true)} aria-label="Hỏi TuTin" className="fixed bottom-[5.25rem] right-3 z-30 flex size-13 items-center justify-center rounded-full bg-[#0f2854] text-white shadow-[0_10px_24px_-8px_rgba(15,40,84,0.7)] md:hidden">
          <IconLogo className="size-7 [--logo-check:#0f2854]" />
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Trợ lý TuTin"
          className="fixed inset-0 z-50 flex flex-col bg-[#f5f8fc] md:inset-y-0 md:left-auto md:right-0 md:w-[440px] md:border-l md:border-[#c9daf0] md:shadow-[-20px_0_50px_-30px_rgba(15,40,84,0.5)]"
        >
          <header className="flex flex-col gap-2 bg-[#0f2854] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/12">
                <IconLogo className="size-6 [--logo-check:#0f2854]" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold leading-tight">Trợ lý TuTin</h2>
                <p className="truncate text-sm text-white/75">
                  {/* Điện thoại hẹp: có số liệu thì chỉ hiện số liệu, để không bị cắt thành "8/8 …". */}
                  <span className={stats.turns ? "hidden sm:inline" : ""}>Đứng về phía người mua · </span>
                  {stats.turns ? `${stats.free}/${stats.turns} câu không tốn lượt AI` : "luật trước, AI khi cần"}
                </p>
              </div>
              {msgs.length > 0 && (
                <button type="button" onClick={clearChat} aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới" className="flex size-11 items-center justify-center rounded-lg text-white/85 hover:bg-white/10">
                  <IconRefresh className="size-5" />
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="Đóng trợ lý" className="flex size-11 items-center justify-center rounded-lg hover:bg-white/10">
                <IconX className="size-6" />
              </button>
            </div>
            <ContextChip ctx={ctx} />
          </header>

          <div ref={listRef} className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4 [scrollbar-width:thin]" aria-live="polite">
            {msgs.length === 0 && (
              <div className="flex flex-col gap-3 px-1">
                <div className="rounded-2xl rounded-tl-md bg-white p-4 text-base leading-relaxed text-[#0f2854] shadow-[0_1px_2px_rgba(15,40,84,0.08)]">
                  <p className="font-bold">Chào bạn, mình là TuTin.</p>
                  <p className="mt-1 text-[#2b3f61]">Mình tìm hàng, soạn cả giỏ theo ngân sách, chọn size theo số đo, so sánh, kiểm giá, lo đổi trả và nhắc khi bạn sắp tiêu quá tay. Bạn cần gì?</p>
                </div>
                <ul className="flex flex-col gap-2" aria-label="Gợi ý">
                  {starters.map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => send(s)} className="w-full rounded-xl border border-[#c9daf0] bg-white px-3.5 py-2.5 text-left text-base font-semibold text-[#1c4d8d] transition-colors hover:border-[#1c4d8d] hover:bg-[#eaf2fc]">
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="px-1 text-sm text-[#55657f]">
                  Hồ sơ số đo và ngân sách chỉ lưu trên máy này, gửi kèm từng câu khi cần.{" "}
                  <Link href="/ho-so" onClick={() => window.matchMedia("(max-width: 767px)").matches && setOpen(false)} className="font-semibold text-[#1c4d8d] underline underline-offset-2">
                    Sửa hồ sơ
                  </Link>
                </p>
              </div>
            )}
            {msgs.map((m) =>
              m.role === "user" ? (
                <div key={m.id} data-msg className="max-w-[85%] self-end whitespace-pre-line rounded-2xl rounded-tr-md bg-[#1c4d8d] px-3.5 py-2.5 text-base leading-relaxed text-white">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} data-msg className="flex w-full flex-col gap-2">
                  {m.pending ? (
                    <div data-pending className="self-start rounded-2xl rounded-tl-md bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,40,84,0.08)]">
                      <Thinking />
                    </div>
                  ) : m.error ? (
                    <div role="alert" className="flex flex-col items-start gap-2 self-start rounded-2xl rounded-tl-md border border-[#f2c9a0] bg-[#fff7ed] px-4 py-3 text-base text-[#7c2d12]">
                      {m.error}
                    </div>
                  ) : (
                    <>
                      {(m.blocks ?? []).map((b, i) => (
                        <BlockView key={i} block={b} msgId={m.id} index={i} checks={m.checks} send={send} disabled={busy} />
                      ))}
                      {m.usage && <UsageLine usage={m.usage} />}
                    </>
                  )}
                </div>
              ),
            )}
          </div>

          <form
            className="flex items-end gap-2 border-t border-[#d8e4f3] bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor="tl-input" className="sr-only">
              Nhắn cho TuTin
            </label>
            <textarea
              id="tl-input"
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={2000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Hỏi TuTin: “quà cho bố dưới 1 triệu”…"
              className="max-h-36 min-h-12 flex-1 resize-none rounded-xl border border-[#c9daf0] bg-[#f8fbff] px-3.5 py-3 text-base leading-snug text-[#0f2854] outline-none [field-sizing:content] placeholder:text-[#6b7c96] focus:border-[#1c4d8d] focus:ring-2 focus:ring-[#bde8f5]"
            />
            <button type="submit" disabled={!draft.trim() || busy} aria-label="Gửi" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#1c4d8d] text-white transition-colors hover:bg-[#0f2854] disabled:bg-[#9fb3cf]">
              <IconSend className="size-5" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
