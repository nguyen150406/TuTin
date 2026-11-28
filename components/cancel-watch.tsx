"use client";

import Link from "next/link";
import { useState } from "react";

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
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-5 pt-16">
      {state.phase === "done" ? (
        <>
          <h1 className="text-2xl font-bold text-stone-900">Đã hủy canh giá</h1>
          <p className="text-lg text-stone-700">{state.text ? `TuTin sẽ không gửi email về "${state.text}" nữa.` : "TuTin sẽ không gửi email nữa."} Email của bạn đã được xóa.</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold text-stone-900">Hủy canh giá?</h1>
          <p className="text-lg text-stone-700">Bấm nút dưới đây, TuTin sẽ dừng canh giá và xóa email của bạn.</p>
          {state.phase === "error" && (
            <p role="alert" className="text-lg text-red-800">
              {state.text}
            </p>
          )}
          <button
            type="button"
            onClick={cancel}
            disabled={state.phase === "busy" || !token}
            className="min-h-14 rounded-2xl bg-teal-700 px-6 text-lg font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {state.phase === "busy" ? "Đang hủy…" : "Hủy canh giá"}
          </button>
        </>
      )}
      <Link href="/" className="flex min-h-12 items-center justify-center rounded-2xl border-2 border-stone-300 px-6 text-lg font-semibold text-stone-800 hover:bg-stone-100">
        Về trang chủ
      </Link>
    </main>
  );
}
