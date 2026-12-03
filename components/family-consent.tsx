"use client";

import Link from "next/link";
import { useState } from "react";
import { btn, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Trang người nhận trả lời lời mời (consent). Phải BẤM nút mới đồng ý / từ chối – trình quét thư hay tự mở link.
export function FamilyConsent({ token }: { token: string }) {
  const [state, setState] = useState<{ phase: "idle" | "busy" | "done" | "error"; text?: string }>({ phase: "idle" });
  const answer = async (accept: boolean) => {
    setState({ phase: "busy" });
    try {
      const res = await fetch("/api/family/respond", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, accept }) });
      const body = (await res.json().catch(() => ({}))) as { owner_label?: string; status?: string; message?: string };
      if (!res.ok) return setState({ phase: "error", text: body.message ?? "Có lỗi phía TuTin, bạn thử lại nhé." });
      setState({
        phase: "done",
        text:
          body.status === "active"
            ? `Bạn sẽ nhận email khi ${body.owner_label ?? "người thân"} bấm gửi cảnh báo từ TuTin. Bạn không xem được lịch sử của họ. Muốn dừng, mở lại link này và bấm "Không nhận nữa".`
            : "Đã dừng. Bạn sẽ không nhận cảnh báo nữa và email của bạn đã được xóa khỏi liên kết.",
      });
    } catch {
      setState({ phase: "error", text: "Không kết nối được, bạn kiểm tra mạng nhé." });
    }
  };
  return (
    <Shell header={<AppHeader mode="mua" />}>
      <main className="flex flex-col gap-5 pt-6">
        {state.phase === "done" ? (
          <>
            <h1 className="text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">Đã lưu lựa chọn của bạn</h1>
            <p className="text-lg leading-relaxed text-ink-2">{state.text}</p>
          </>
        ) : (
          <>
            <h1 className="text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">Nhận cảnh báo cho người thân?</h1>
            <p className="text-lg leading-relaxed text-ink-2">
              Khi người thân dùng TuTin và thấy rủi ro (ví dụ bị đòi chuyển tiền, xin mã OTP), họ có thể bấm gửi cho bạn một email ngắn kèm phiếu kiểm đã che số tài khoản, số điện thoại. TuTin không gửi gì nếu họ không bấm.
            </p>
            {!token && (
              <p role="alert" className="text-lg font-semibold text-stop">
                Link này thiếu mã xác nhận. Bạn mở lại đúng link trong email TuTin gửi nhé.
              </p>
            )}
            {state.phase === "error" && (
              <p role="alert" className="text-lg font-semibold text-stop">
                {state.text}
              </p>
            )}
            <button type="button" onClick={() => answer(true)} disabled={state.phase === "busy" || !token} className={btn.primary}>
              Đồng ý nhận cảnh báo
            </button>
            <button type="button" onClick={() => answer(false)} disabled={state.phase === "busy" || !token} className={btn.secondary}>
              Không nhận nữa / Từ chối
            </button>
          </>
        )}
        <Link href="/" className={`${btn.quiet} self-center text-lg`}>
          Về trang chủ TuTin
        </Link>
      </main>
    </Shell>
  );
}
