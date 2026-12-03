"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { INTERESTS, profileSummary, type Profile } from "@/lib/personal/profile";
import { suggestSize } from "@/lib/personal/size";
import { usePageContext } from "@/lib/ui/assistant-bus";
import { readAddress, type Address } from "@/lib/ui/cart";
import { clearChat } from "@/lib/ui/chat";
import { saveProfile, useProfile } from "@/lib/ui/profile";
import { IconArrowRight, IconBox, IconHeart, IconMapPin, IconUser, IconWallet } from "../icons";
import { AddressForm, addressOk } from "./address-form";
import { ChoMauFrame } from "./frame";

// Hồ sơ "Tôi": số đo để TuTin chọn size, tuổi / giới tính / sở thích để gợi ý món hợp, sổ địa chỉ.
// Tất cả chỉ nằm trên máy (localStorage); TuTin chỉ nhận kèm từng câu hỏi, server không lưu.

const LOCAL_KEYS = ["tutin:profile", "tutin:budget", "chomau:address", "chomau:cart", "chomau:favorites"];

type Num = "birth_year" | "height_cm" | "weight_kg" | "chest_cm" | "waist_cm" | "hip_cm" | "foot_cm";
const FIELDS: [Num, string, string, number, number][] = [
  ["height_cm", "Chiều cao (cm)", "165", 80, 220],
  ["weight_kg", "Cân nặng (kg)", "55", 15, 200],
  ["foot_cm", "Chiều dài bàn chân (cm)", "24,5", 12, 33],
  ["chest_cm", "Vòng ngực (cm)", "86", 50, 160],
  ["waist_cm", "Vòng eo (cm)", "68", 40, 160],
  ["hip_cm", "Vòng mông (cm)", "92", 50, 170],
];

function ProfileForm({ p }: { p?: Profile }) {
  const [gender, setGender] = useState(p?.gender);
  const [vals, setVals] = useState<Record<Num, string>>(() => Object.fromEntries((["birth_year", ...FIELDS.map((f) => f[0])] as Num[]).map((k) => [k, p?.[k] ? String(p[k]).replace(".", ",") : ""])) as Record<Num, string>);
  const [fit, setFit] = useState(p?.fit);
  const [interests, setInterests] = useState<Profile["interests"]>(p?.interests ?? []);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | undefined>();
  const year = new Date().getFullYear();
  const field = "min-h-11 w-full rounded-lg border border-[#dbe3e1] bg-white px-3 text-base font-normal outline-none focus:border-[#0f766e]";
  const draft = (): Profile | string => {
    const out: Profile = { gender, fit, interests: interests?.length ? interests : undefined };
    const limits: Record<Num, [number, number, string]> = { birth_year: [1930, year - 5, "Năm sinh"], ...Object.fromEntries(FIELDS.map((f) => [f[0], [f[3], f[4], f[1]]])) } as Record<Num, [number, number, string]>;
    for (const [k, raw] of Object.entries(vals) as [Num, string][]) {
      if (!raw.trim()) continue;
      const n = Number(raw.replace(",", "."));
      const [lo, hi, label] = limits[k];
      if (!Number.isFinite(n) || n < lo || n > hi) return `${label.replace(/ \(.*\)/, "")} nên trong khoảng ${lo}–${hi}`;
      out[k] = k === "birth_year" ? Math.round(n) : n;
    }
    return out;
  };
  const d = draft();
  const preview = typeof d === "string" ? undefined : d;
  const shirt = suggestSize("Size", ["S", "M", "L", "XL", "XXL"], preview, { name: "Áo thun", cat: "thoi-trang" });
  const shoe = suggestSize("Size", ["36", "37", "38", "39", "40", "41", "42", "43", "44"], preview, { name: "Giày thể thao", cat: "giay-dep" });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const v = draft();
        if (typeof v === "string") return setErr(v);
        setErr(undefined);
        saveProfile(Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as Profile);
        setSaved(true);
        window.setTimeout(() => setSaved(false), 3000);
      }}
    >
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-base font-bold">Giới tính</legend>
        <div className="flex gap-2">
          {([["nam", "Nam"], ["nu", "Nữ"], [undefined, "Không nói"]] as const).map(([g, label]) => (
            <button key={label} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={`min-h-11 flex-1 rounded-lg border-2 text-base font-semibold ${gender === g ? "border-[#0f766e] bg-[#eef8f6] text-[#0b5f56]" : "border-[#dbe3e1]"}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-base font-bold">
        Năm sinh
        <input inputMode="numeric" value={vals.birth_year} onChange={(e) => setVals((v) => ({ ...v, birth_year: e.target.value }))} placeholder="1995" className={field} />
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {FIELDS.map(([k, label, ph]) => (
          <label key={k} className="flex flex-col gap-1 text-sm font-bold">
            {label}
            <input inputMode="decimal" value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={ph} className={field} />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-base font-bold">Thích mặc</legend>
        <div className="flex gap-2">
          {([["om", "Ôm"], ["vua", "Vừa"], ["rong", "Rộng"]] as const).map(([f, label]) => (
            <button key={f} type="button" aria-pressed={fit === f} onClick={() => setFit(fit === f ? undefined : f)} className={`min-h-11 flex-1 rounded-lg border-2 text-base font-semibold ${fit === f ? "border-[#0f766e] bg-[#eef8f6] text-[#0b5f56]" : "border-[#dbe3e1]"}`}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-base font-bold">Quan tâm (để trang chủ gợi ý đúng gu)</legend>
        <div className="flex flex-wrap gap-1.5">
          {INTERESTS.map((it) => {
            const on = interests?.includes(it);
            return (
              <button key={it} type="button" aria-pressed={on} onClick={() => setInterests((x) => (on ? x?.filter((y) => y !== it) : [...(x ?? []), it]))} className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${on ? "border-[#0f766e] bg-[#0f766e] text-white" : "border-[#d5dfdc] bg-white"}`}>
                {it}
              </button>
            );
          })}
        </div>
      </fieldset>
      {(shirt || shoe) && (
        <p className="rounded-xl bg-[#f3f8fd] px-4 py-3 text-base text-[#0f2854]">
          Với số đo này TuTin sẽ gợi ý: {[shirt && `áo size ${shirt.value}`, shoe && `giày size ${shoe.value}`].filter(Boolean).join(", ")} (vẫn đối chiếu bảng size từng shop).
        </p>
      )}
      {err && (
        <p role="alert" className="text-sm font-semibold text-[#a8232a]">
          {err}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" className="min-h-12 rounded-xl bg-[#0f766e] px-5 text-base font-bold text-white hover:bg-[#0b5f56]">
          Lưu hồ sơ
        </button>
        {saved && (
          <span role="status" className="text-base font-semibold text-[#0b5f56]">
            Đã lưu trên máy này
          </span>
        )}
      </div>
    </form>
  );
}

export function ProfilePage() {
  usePageContext({ page: "profile", title: "Hồ sơ" });
  const profile = useProfile();
  const [mounted, setMounted] = useState(false);
  const [addr, setAddr] = useState<Address | undefined>();
  const [editAddr, setEditAddr] = useState(false);
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setAddr(readAddress());
    setMounted(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const summary = profile ? profileSummary(profile) : "";

  return (
    <ChoMauFrame wide={false}>
      <section className="flex items-center gap-3">
        <span className="flex size-14 items-center justify-center rounded-full bg-[#0f2854] text-white">
          <IconUser className="size-7" />
        </span>
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.02em]">Tôi</h1>
          <p className="text-base text-[#55625f]">{summary || "Chưa có hồ sơ: điền vài số đo để TuTin chọn size giúp bạn."}</p>
        </div>
      </section>

      <nav aria-label="Lối tắt" className="grid grid-cols-3 gap-2">
        {[
          { href: "/don", label: "Đơn mua", icon: IconBox },
          { href: "/yeu-thich", label: "Yêu thích", icon: IconHeart },
          { href: "/ngan-sach", label: "Ngân sách", icon: IconWallet },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl border border-[#e1e8e6] bg-white text-base font-semibold hover:border-[#0f766e]">
            <l.icon className="size-6 text-[#0f766e]" />
            {l.label}
          </Link>
        ))}
      </nav>

      <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4">
        <h2 className="text-lg font-extrabold">Số đo và sở thích</h2>
        <p className="-mt-1 text-sm text-[#55625f]">Chỉ lưu trên máy này. TuTin dùng để chọn size và gợi ý món hợp tuổi, giới tính; không lưu lên máy chủ.</p>
        {mounted && <ProfileForm p={profile} />}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-[#e1e8e6] bg-white p-4">
        <h2 className="flex items-center gap-2 text-lg font-extrabold">
          <IconMapPin className="size-5 text-[#0f766e]" /> Địa chỉ nhận hàng
        </h2>
        {mounted && addressOk(addr) && !editAddr ? (
          <div className="flex items-start justify-between gap-3 text-base">
            <p>
              <b>{addr!.name}</b> · {addr!.phone}
              <br />
              {addr!.line}, {addr!.area}
            </p>
            <button type="button" onClick={() => setEditAddr(true)} className="min-h-11 shrink-0 px-2 font-bold text-[#0f766e] underline underline-offset-4">
              Sửa
            </button>
          </div>
        ) : mounted ? (
          <AddressForm
            initial={addr}
            onSaved={(a) => {
              setAddr(a);
              setEditAddr(false);
            }}
          />
        ) : null}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl border border-[#e1e8e6] bg-white p-4">
        <h2 className="text-lg font-extrabold">Công cụ khác của TuTin</h2>
        {[
          { href: "/kiem-tra", label: "Kiểm link, tin nhắn hoặc ảnh chụp ngoài sàn", note: "Dán link shop lạ, tin nhắn đòi chuyển khoản…" },
          { href: "/nguoi-than", label: "Bảo vệ người thân", note: "Nhận cảnh báo khi bố mẹ sắp chuyển tiền cho shop đáng ngờ" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex min-h-14 items-center justify-between gap-3 rounded-xl px-1 py-2 hover:bg-[#f4f7f6]">
            <span>
              <span className="block text-base font-semibold">{l.label}</span>
              <span className="text-sm text-[#55625f]">{l.note}</span>
            </span>
            <IconArrowRight className="size-5 shrink-0 text-[#55625f]" />
          </Link>
        ))}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl border border-[#f2c9c9] bg-white p-4">
        <h2 className="text-lg font-extrabold">Dữ liệu trên máy này</h2>
        <p className="text-base text-[#55625f]">Hồ sơ, số đo, địa chỉ, ngân sách, giỏ hàng, yêu thích và cuộc trò chuyện với TuTin chỉ nằm trong trình duyệt này. Đơn đã đặt trên sàn mô phỏng vẫn giữ theo mã thiết bị.</p>
        {cleared ? (
          <p role="status" className="text-base font-semibold text-[#0b5f56]">
            Đã xóa dữ liệu trên máy.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("Xóa hồ sơ, địa chỉ, ngân sách, giỏ hàng, yêu thích và cuộc trò chuyện trên máy này?")) return;
              LOCAL_KEYS.forEach((k) => localStorage.removeItem(k));
              saveProfile(undefined);
              clearChat();
              window.dispatchEvent(new Event("chomau-cart"));
              window.dispatchEvent(new Event("chomau-fav"));
              window.dispatchEvent(new Event("local:tutin:budget"));
              setAddr(undefined);
              setCleared(true);
            }}
            className="min-h-12 self-start rounded-xl border-2 border-[#f2c9c9] px-4 text-base font-bold text-[#a8232a] hover:bg-[#fdf1f1]"
          >
            Xóa dữ liệu trên máy
          </button>
        )}
      </section>
    </ChoMauFrame>
  );
}
