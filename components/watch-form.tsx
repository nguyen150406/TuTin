"use client";

import { useState } from "react";
import type { CheckResult } from "@/lib/schema/check";
import { vnd } from "@/lib/ui/check-state";
import { lowestPrice, suggestedTarget, watchTargets } from "@/lib/watch/targets";
import { IconCheckCircle, IconMail } from "./icons";
import { btn, card, field } from "./ui";

// Canh giá (SAA-34, docs/03 mục 3.5): "Báo tôi khi có giá ≤ […]đ ở nơi uy tín" · email · [Bật canh giá].
// Mở ngay trong thẻ kết quả (không dùng bottom sheet: dễ dùng với trình đọc màn hình và chữ lớn).

export function canWatch(result: CheckResult): boolean {
  return result.verdict !== "dung_mua" && result.verdict !== "chua_du_du_lieu" && watchTargets(result).length > 0;
}

const digits = (s: string) => Number(s.replace(/\D/g, "")) || 0;

export function WatchForm({ result, checkId, primary }: { result: CheckResult; checkId: string; primary: boolean }) {
  const targets = watchTargets(result);
  const low = lowestPrice(targets);
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(() => String(suggestedTarget(targets) ?? ""));
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ phase: "idle" | "busy" | "done" | "error"; text?: string }>({ phase: "idle" });

  const target = digits(price);
  const tooHigh = Boolean(low && target >= low);

  const submit = async () => {
    setState({ phase: "busy" });
    try {
      const res = await fetch("/api/watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ check_id: checkId, email: email.trim(), target_vnd: target }) });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (res.ok) setState({ phase: "done" });
      else setState({ phase: "error", text: body.message ?? "Có lỗi phía TuTin, bạn thử lại nhé." });
    } catch {
      setState({ phase: "error", text: "Không kết nối được, bạn kiểm tra mạng rồi thử lại nhé." });
    }
  };

  if (state.phase === "done") {
    return (
      <p role="status" className="flex items-start gap-3 rounded-2xl border border-go-line bg-go-soft p-4 text-lg leading-relaxed text-go">
        <IconCheckCircle className="mt-1 size-5 shrink-0" />
        Đã bật. TuTin sẽ kiểm tra mỗi 6 giờ trong 30 ngày. Kiểm tra email để xác nhận hoặc hủy.
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className={`${primary ? btn.primary : btn.outline} w-full`}
      >
        <IconMail className="size-5" />
        {primary ? "Canh giá giúp tôi" : "Báo tôi khi giá giảm"}
      </button>
    );
  }

  return (
    <form
      className={`${card} flex flex-col gap-3 p-5`}
      onSubmit={(e) => {
        e.preventDefault();
        if (target >= 1000 && !tooHigh && email.trim()) void submit();
      }}
    >
      <h2 className="text-xl font-bold text-ink">Canh giá giúp bạn</h2>
      <label htmlFor="watch-price" className="text-lg leading-relaxed text-ink-2">
        Báo tôi khi có giá từ bao nhiêu trở xuống ở nơi uy tín
      </label>
      <div className="flex items-center gap-2">
        <input
          id="watch-price"
          inputMode="numeric"
          value={target ? target.toLocaleString("de-DE") : ""}
          onChange={(e) => setPrice(e.target.value)}
          aria-describedby="watch-price-hint"
          className={`${field} min-h-14 text-xl font-bold tabular-nums`}
        />
        <span className="text-lg font-semibold text-ink-2">đ</span>
      </div>
      <p id="watch-price-hint" className={`text-base ${tooHigh ? "font-semibold text-stop" : "text-ink-3"}`}>
        {low ? (tooHigh ? `Đang có nơi bán ${vnd(low)} rồi, bạn đặt thấp hơn nhé.` : `Giá tốt nhất hiện tại: ${vnd(low)}.`) : ""}
        {` TuTin canh ${targets.length} nơi bán.`}
      </p>
      <label htmlFor="watch-email" className="mt-1 text-lg text-ink-2">
        Email nhận báo giá
      </label>
      <input
        id="watch-email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="ban@vidu.com"
        className={`${field} min-h-14`}
      />
      <p className="text-base text-ink-3">Email chỉ dùng để báo giá, xóa khi hết canh giá.</p>
      {state.phase === "error" && (
        <p role="alert" className="text-lg font-semibold text-stop">
          {state.text}
        </p>
      )}
      <button
        type="submit"
        disabled={state.phase === "busy" || target < 1000 || tooHigh || !email.trim()}
        className={`${btn.primary} mt-1`}
      >
        {state.phase === "busy" ? "Đang bật…" : "Bật canh giá"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className={`${btn.quiet} self-center text-lg`}>
        Để sau
      </button>
    </form>
  );
}
