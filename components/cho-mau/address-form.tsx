"use client";

import { useState } from "react";
import { saveAddress, type Address } from "@/lib/ui/cart";

// Địa chỉ nhận hàng: chỉ lưu trên máy (sàn mô phỏng không giao thật, không gửi địa chỉ lên server).

export const addressOk = (a?: Partial<Address>) => Boolean(a?.name?.trim() && /^0\d{9}$/.test((a.phone ?? "").replace(/\D/g, "")) && a.line?.trim() && a.area?.trim());

export function AddressForm({ initial, onSaved, compact }: { initial?: Address; onSaved: (a: Address) => void; compact?: boolean }) {
  const [a, setA] = useState<Address>(initial ?? { name: "", phone: "", line: "", area: "" });
  const [tried, setTried] = useState(false);
  const phoneBad = tried && !/^0\d{9}$/.test(a.phone.replace(/\D/g, ""));
  const field = `min-h-11 w-full rounded-lg border bg-white px-3 text-base outline-none focus:border-[#0f766e] ${compact ? "border-[#c9daf0]" : "border-[#dbe3e1]"}`;
  const set = (k: keyof Address) => (e: React.ChangeEvent<HTMLInputElement>) => setA((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!addressOk(a)) return;
        const clean = { name: a.name.trim(), phone: a.phone.replace(/\D/g, ""), line: a.line.trim(), area: a.area.trim() };
        saveAddress(clean);
        onSaved(clean);
      }}
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-bold">
          Họ tên người nhận
          <input autoComplete="name" value={a.name} onChange={set("name")} className={field} aria-invalid={tried && !a.name.trim()} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          Số điện thoại
          <input autoComplete="tel" inputMode="tel" value={a.phone} onChange={set("phone")} placeholder="09xxxxxxxx" className={field} aria-invalid={phoneBad} aria-describedby={phoneBad ? "addr-phone-err" : undefined} />
          {phoneBad && (
            <span id="addr-phone-err" className="font-semibold text-[#b42318]">
              Số điện thoại gồm 10 số, bắt đầu bằng 0
            </span>
          )}
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-bold">
        Số nhà, tên đường
        <input autoComplete="street-address" value={a.line} onChange={set("line")} className={field} aria-invalid={tried && !a.line.trim()} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold">
        Phường / xã, tỉnh / thành phố
        <input autoComplete="address-level2" value={a.area} onChange={set("area")} placeholder="Phường Bến Nghé, TP. Hồ Chí Minh" className={field} aria-invalid={tried && !a.area.trim()} />
      </label>
      {tried && !addressOk(a) && !phoneBad && <p className="text-sm font-semibold text-[#b42318]">Bạn điền đủ các ô giúp mình nhé.</p>}
      <button type="submit" className={`min-h-11 rounded-xl px-4 text-base font-bold text-white ${compact ? "bg-[#1c4d8d] hover:bg-[#0f2854]" : "bg-[#0f766e] hover:bg-[#0b5f56]"}`}>
        Lưu địa chỉ
      </button>
      <p className="text-sm text-[#55625f]">Địa chỉ chỉ lưu trên máy này – sàn mô phỏng không giao hàng thật.</p>
    </form>
  );
}
