"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getFamilyKey } from "@/lib/ui/family-key";
import { IconCheck, IconUsers } from "./icons";
import { btn, card, field, Shell } from "./ui";
import { AppHeader } from "./app-header";

// Quản lý người thân nhận cảnh báo (Consent & Preferences). Không có tài khoản: khóa ngẫu nhiên trên máy này.
// Người nhận phải tự đồng ý qua email; chủ thu hồi bất cứ lúc nào. Không theo dõi ngầm.

type Link_ = { id: string; recipient_label: string; email: string; status: "pending" | "active" };

export function FamilyManager({ enabled }: { enabled: boolean }) {
  const [links, setLinks] = useState<Link_[]>([]);
  const [owner, setOwner] = useState("");
  const [label, setLabel] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const key = getFamilyKey();
    if (!key) return setLinks([]);
    const res = await fetch("/api/family/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner_key: key }) }).catch(() => undefined);
    if (res?.ok) setLinks(((await res.json()) as { links: Link_[] }).links);
  }, []);

  useEffect(() => {
    // localStorage chỉ có ở trình duyệt → đọc sau khi gắn.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (enabled) void load();
  }, [enabled, load]);

  const invite = async () => {
    setBusy(true);
    setMsg(undefined);
    try {
      const res = await fetch("/api/family/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner_key: getFamilyKey(true), owner_label: owner.trim(), recipient_label: label.trim(), email: email.trim() }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) setMsg({ ok: false, text: body.message ?? "Chưa gửi được lời mời." });
      else {
        setMsg({ ok: true, text: `Đã gửi lời mời. Khi ${label.trim()} bấm đồng ý trong email, bạn mới gửi cảnh báo cho họ được.` });
        setLabel("");
        setEmail("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    const key = getFamilyKey();
    if (!key) return;
    await fetch("/api/family/revoke", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner_key: key, link_id: id }) }).catch(() => undefined);
    await load();
  };

  return (
    <Shell header={<AppHeader mode="mua" />}>
      <main className="flex flex-col gap-7">
        <div className="flex flex-col gap-3 border-b border-line pb-4">
          <h1 className="flex items-center gap-3 text-[1.875rem] font-extrabold tracking-[-0.03em] leading-tight text-ink">
            <IconUsers className="size-8 shrink-0 text-brand" /> Người thân nhận cảnh báo
          </h1>
          <p className="text-lg leading-relaxed text-ink-2">Khi TuTin thấy rủi ro (đòi chuyển tiền lạ, xin mã OTP…), bạn có thể bấm gửi một email ngắn cho người thân đã đồng ý. TuTin không gửi gì nếu bạn không bấm, và người thân không xem được lịch sử của bạn.</p>
        </div>

        {!enabled ? (
          <p className="rounded-lg border border-line bg-surface p-5 text-lg leading-relaxed text-ink-2">Máy chủ này chưa bật gửi email nên chưa liên kết được người thân. Bạn vẫn dùng nút &ldquo;Gửi người thân xem&rdquo; trên phiếu kiểm để chia sẻ qua Zalo nhé.</p>
        ) : (
          <>
            {links.length > 0 && (
              <ul className={`${card} divide-y divide-line`}>
                {links.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="text-lg font-bold text-ink">{l.recipient_label}</p>
                      <p className="text-base text-ink-3">
                        {l.email} ·{" "}
                        {l.status === "active" ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-go">
                            <IconCheck className="size-4" /> Đã đồng ý
                          </span>
                        ) : (
                          "Chờ đồng ý qua email"
                        )}
                      </p>
                    </div>
                    <button type="button" onClick={() => void revoke(l.id)} className={`${btn.quiet} shrink-0 text-base`}>
                      Thu hồi
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              className={`${card} flex flex-col gap-4 p-5`}
              onSubmit={(e) => {
                e.preventDefault();
                void invite();
              }}
            >
              <h2 className="text-lg font-bold text-ink">Mời người thân</h2>
              <label className="flex flex-col gap-1.5">
                <span className="text-base font-semibold text-ink-2">Tên của bạn trong email (người thân nhận ra)</span>
                <input value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={40} required placeholder="Ví dụ: Mẹ Lan" className={`${field} min-h-13`} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-base font-semibold text-ink-2">Gọi người thân là</span>
                <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} required placeholder="Ví dụ: Con gái" className={`${field} min-h-13`} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-base font-semibold text-ink-2">Email người thân</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} required className={`${field} min-h-13`} />
              </label>
              {msg && (
                <p role="status" className={`text-lg leading-relaxed ${msg.ok ? "text-go" : "font-semibold text-stop"}`}>
                  {msg.text}
                </p>
              )}
              <button type="submit" disabled={busy || links.length >= 3} className={btn.primary}>
                {busy ? "Đang gửi lời mời…" : links.length >= 3 ? "Đã đủ 3 người thân" : "Gửi lời mời"}
              </button>
              <p className="text-base leading-relaxed text-ink-3">Liên kết gắn với trình duyệt trên máy này. Xóa dữ liệu trình duyệt thì phải mời lại.</p>
            </form>
          </>
        )}
        <Link href="/" className={btn.secondary}>
          Về trang chủ
        </Link>
      </main>
    </Shell>
  );
}
