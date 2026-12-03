"use client";

import { useState, type FormEvent } from "react";
import { setAccount, type Account } from "@/lib/ui/account";
import { IconSparkle, IconStore } from "./icons";
import { btn, field } from "./ui";

// Khung đăng nhập / tạo tài khoản dùng chung hai chế độ (spec khung chung, mục 2). Một tài khoản TuTin:
// người mua không cần đăng nhập để kiểm; đăng nhập để xem lại món đã kiểm và quản lý shop.

type Mode = "login" | "register";

async function post(path: string, body?: unknown): Promise<Account> {
  const res = await fetch(`/api/ban-hang/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = (await res.json().catch(() => ({}))) as { account?: Account; message?: string };
  if (!res.ok || !data.account) throw new Error(data.message ?? "Chưa đăng nhập được, bạn thử lại nhé.");
  return data.account;
}

export function AuthPanel({ showDemo = false, onAuthed }: { showDemo?: boolean; onAuthed?: (a: Account) => void }) {
  const [mode, setMode] = useState<Mode>("login");
  const [form, setForm] = useState({ email: "", password: "", shop_name: "" });
  const [busy, setBusy] = useState<"demo" | "form">();
  const [err, setErr] = useState<string>();

  const done = (a: Account) => {
    setAccount(a);
    onAuthed?.(a);
  };
  const run = async (kind: "demo" | "form", f: () => Promise<Account>) => {
    setBusy(kind);
    setErr(undefined);
    try {
      done(await f());
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = mode === "login" ? { email: form.email, password: form.password } : { email: form.email, password: form.password, shop_name: form.shop_name.trim() || undefined };
    void run("form", () => post(mode === "login" ? "dang-nhap" : "dang-ky", body));
  };

  return (
    <div className="flex flex-col gap-5">
      {showDemo && (
        <div className="flex flex-col gap-2 border-b border-line pb-5">
          <button type="button" disabled={Boolean(busy)} onClick={() => void run("demo", () => post("dung-thu"))} className={`${btn.primary} w-full`}>
            <IconStore className="size-5" />
            {busy === "demo" ? "Đang tạo shop mẫu…" : "Dùng thử với shop mẫu"}
          </button>
          <p className="text-sm leading-relaxed text-ink-3">Không cần đăng ký. Shop mẫu có 18 sản phẩm, 90 ngày đơn hàng trên 4 sàn, tự xóa sau 7 ngày.</p>
        </div>
      )}
      <div role="tablist" aria-label="Đăng nhập hoặc tạo tài khoản" className="grid grid-cols-2 gap-1 rounded-full bg-surface-alt p-1">
        {(["login", "register"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setErr(undefined);
            }}
            className={`min-h-12 rounded-full text-base font-bold transition-colors ${mode === m ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"}`}
          >
            {m === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-base font-semibold text-ink-2">
          Email
          <input type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={`${field} min-h-14`} />
        </label>
        <label className="flex flex-col gap-1.5 text-base font-semibold text-ink-2">
          <span>
            Mật khẩu {mode === "register" && <span className="font-normal text-ink-3">(ít nhất 8 ký tự)</span>}
          </span>
          <input
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={mode === "register" ? 8 : 1}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className={`${field} min-h-14`}
          />
        </label>
        {mode === "register" && (
          <label className="flex flex-col gap-1.5 text-base font-semibold text-ink-2">
            <span>
              Tên shop <span className="font-normal text-ink-3">(nếu bạn bán hàng, có thể để trống)</span>
            </span>
            <input maxLength={80} value={form.shop_name} onChange={(e) => setForm({ ...form, shop_name: e.target.value })} placeholder="VD: Nhà Gốm Bát Tràng" className={`${field} min-h-14`} />
          </label>
        )}
        {err && (
          <p role="alert" className="rounded-2xl bg-stop-soft px-4 py-3 text-base text-stop">
            {err}
          </p>
        )}
        {/* Ở Kênh người bán, "Dùng thử" là nút chính; đăng nhập là nút phụ để không có hai nút chính. */}
        <button type="submit" disabled={Boolean(busy)} className={`${showDemo ? btn.outline : btn.primary} w-full`}>
          <IconSparkle className="size-5" />
          {busy === "form" ? "Đang xử lý…" : mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
        </button>
      </form>

    </div>
  );
}
