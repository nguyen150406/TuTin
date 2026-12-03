"use client";

import Link from "next/link";
import { useState } from "react";
import { btn, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Trang hủy canh giá (SAA-34): người dùng bấm nút mới hủy (không hủy khi chỉ mở link).
export function CancelWatch({ token }: { token: string }) {
  const [state, setState] = useState<{ phase: "idle" | "busy" | "done" | "error"; text?: string }>({ phase: "idle" });
  const cancel = async () => {
    setState({ phase: "busy" });
    try {
      const res = await fetch("/api/watch/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      const body = (await res.json().catch(() => ({}))) as { product_name?: string; message?: string };
      if (res.ok) setState({ phase: "done", text: body.product_name });
      else setState({ phase: "error", text: body.message ?? "Có lỗi phía TuTin, bạn thử lại nhé." });
    } catch {
      setState({ phase: "error", text: "Không kết nối được, bạn kiểm tra mạng rồi thử lại nhé." });
    }
  };
  return (
    <Shell header={<AppHeader mode="mua" />}>
    <main className="flex flex-col gap-5 pt-6">
      {state.phase === "done" ? (
        <>
          <h1 className="text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">Đã hủy canh giá</h1>
          <p className="text-lg leading-relaxed text-ink-2">{state.text ? `TuTin sẽ không gửi email về "${state.text}" nữa.` : "TuTin sẽ không gửi email nữa."} Email của bạn đã được xóa.</p>
        </>
      ) : (
        <>
          <h1 className="text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">Hủy canh giá?</h1>
          <p className="text-lg leading-relaxed text-ink-2">Bấm nút dưới đây, TuTin sẽ dừng canh giá và xóa email của bạn.</p>
          {!token && (
            <p role="alert" className="rounded-2xl bg-wait-soft px-4 py-3 text-lg leading-relaxed text-wait">
              Link này thiếu mã hủy. Bạn mở lại đúng link “Hủy canh giá” trong email TuTin đã gửi nhé.
            </p>
          )}
          {state.phase === "error" && (
            <p role="alert" className="text-lg font-semibold text-stop">
              {state.text}
            </p>
          )}
          {token && (
            <button type="button" onClick={cancel} disabled={state.phase === "busy"} className={btn.primary}>
              {state.phase === "busy" ? "Đang hủy…" : "Hủy canh giá"}
            </button>
          )}
        </>
      )}
      <Link href="/" className={btn.secondary}>
        Về trang chủ
      </Link>
    </main>
    </Shell>
  );
}
