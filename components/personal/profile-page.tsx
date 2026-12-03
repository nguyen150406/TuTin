"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { INTERESTS, parseMeasure, profileSummary, type Profile } from "@/lib/personal/profile";
import { sizeForProduct } from "@/lib/personal/size";
import { clearBudgetData } from "@/lib/ui/budget";
import { STORAGE_BLOCKED } from "@/lib/ui/local-store";
import { clearProfile, saveProfile, setPersonalize, usePersonalize, useProfile } from "@/lib/ui/profile";
import { BuyerFrame } from "../buyer-frame";
import { IconUser, IconWallet } from "../icons";
import { btn, card, field } from "../ui";

// /ho-so: số đo để gợi ý size trên kết quả kiểm, tuổi / giới tính / sở thích để tư vấn đúng gu.
// Chỉ nằm trên máy (localStorage); gửi kèm câu tư vấn khi công tắc bật, máy chủ không lưu.

type Num = "birth_year" | "height_cm" | "weight_kg" | "chest_cm" | "waist_cm" | "hip_cm" | "foot_cm";
const FIELDS: [Num, string, string, number, number][] = [
  ["height_cm", "Chiều cao (cm)", "165", 80, 220],
  ["weight_kg", "Cân nặng (kg)", "55", 15, 200],
  ["foot_cm", "Bàn chân dài (cm)", "24,5", 12, 33],
  ["chest_cm", "Vòng ngực (cm)", "86", 50, 160],
  ["waist_cm", "Vòng eo (cm)", "68", 40, 160],
  ["hip_cm", "Vòng mông (cm)", "92", 50, 170],
];

const choice = (on: boolean) =>
  `min-h-12 flex-1 whitespace-nowrap rounded-full border-2 px-2 text-lg font-semibold transition-colors ${on ? "border-brand bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink hover:border-brand"}`;

type Msg = { ok: boolean; text: string };

// Câu báo nằm ở ProfileView: lưu lần đầu / xóa làm form dựng lại (key) mà câu "Đã lưu" vẫn còn.
function ProfileForm({ p, msg, onMsg: setMsg }: { p?: Profile; msg?: Msg; onMsg: (m: Msg | undefined) => void }) {
  const [gender, setGender] = useState(p?.gender);
  const [vals, setVals] = useState<Record<Num, string>>(
    () => Object.fromEntries((["birth_year", ...FIELDS.map((f) => f[0])] as Num[]).map((k) => [k, p?.[k] ? String(p[k]).replace(".", ",") : ""])) as Record<Num, string>,
  );
  const [fit, setFit] = useState(p?.fit);
  const [interests, setInterests] = useState<Profile["interests"]>(p?.interests ?? []);
  const year = new Date().getFullYear();

  const draft = (): Profile | string => {
    const out: Profile = { gender, fit, interests: interests?.length ? interests : undefined };
    const limits = { birth_year: [1930, year - 5, "Năm sinh"], ...Object.fromEntries(FIELDS.map((f) => [f[0], [f[3], f[4], f[1]]])) } as Record<Num, [number, number, string]>;
    for (const [k, raw] of Object.entries(vals) as [Num, string][]) {
      if (!raw.trim()) continue;
      const n = parseMeasure(raw, k);
      const [lo, hi, label] = limits[k];
      if (!Number.isFinite(n) || n < lo || n > hi) return `${label.replace(/ \(.*\)/, "")} nên trong khoảng ${lo}–${hi}`;
      out[k] = k === "birth_year" ? Math.round(n) : n;
    }
    return out;
  };
  const d = draft();
  const preview = typeof d === "string" ? undefined : d;
  const shirt = sizeForProduct(preview, { name: "Áo thun", category: "quan_ao" });
  const shoe = sizeForProduct(preview, { name: "Giày thể thao", category: "giay" });

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const v = draft();
        if (typeof v === "string") return setMsg({ ok: false, text: v });
        const ok = saveProfile(Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as Profile);
        setMsg(ok ? { ok: true, text: "Đã lưu trên máy này." } : { ok: false, text: STORAGE_BLOCKED });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-bold text-ink">Giới tính</legend>
        <div className="flex gap-2">
          {(
            [
              ["nam", "Nam"],
              ["nu", "Nữ"],
              [undefined, "Không nói"],
            ] as const
          ).map(([g, label]) => (
            <button key={label} type="button" aria-pressed={gender === g} onClick={() => setGender(g)} className={choice(gender === g)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5 text-base font-bold text-ink">
        Năm sinh
        <input inputMode="numeric" value={vals.birth_year} onChange={(e) => setVals((v) => ({ ...v, birth_year: e.target.value }))} placeholder="1995" className={`${field} min-h-13`} />
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {FIELDS.map(([k, label, ph]) => (
          <label key={k} className="flex flex-col gap-1.5 text-base font-bold text-ink">
            {label}
            <input inputMode="decimal" value={vals[k]} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} placeholder={ph} className={`${field} min-h-13`} />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-bold text-ink">Thích mặc</legend>
        <div className="flex gap-2">
          {(
            [
              ["om", "Ôm"],
              ["vua", "Vừa"],
              ["rong", "Rộng"],
            ] as const
          ).map(([f, label]) => (
            <button key={f} type="button" aria-pressed={fit === f} onClick={() => setFit(fit === f ? undefined : f)} className={choice(fit === f)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-base font-bold text-ink">Quan tâm (để tư vấn đúng gu)</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((it) => {
            const on = Boolean(interests?.includes(it));
            return (
              <button
                key={it}
                type="button"
                aria-pressed={on}
                onClick={() => setInterests((x) => (on ? x?.filter((y) => y !== it) : [...(x ?? []), it]))}
                className={`min-h-12 rounded-full border-2 px-4 text-base font-semibold transition-colors ${on ? "border-navy bg-navy text-white" : "border-line bg-surface text-ink hover:border-brand"}`}
              >
                {it}
              </button>
            );
          })}
        </div>
      </fieldset>
      {(shirt || shoe) && (
        <p className="rounded-2xl bg-brand-soft px-4 py-3 text-lg leading-relaxed text-ink">
          Với số đo này TuTin gợi ý: {[shirt && `áo size ${shirt.value}`, shoe && `giày size ${shoe.value}`].filter(Boolean).join(", ")}. Khi kiểm quần áo, giày, kết quả sẽ có size cho bạn.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn.primary}>
          Lưu hồ sơ
        </button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} className={`text-base font-semibold ${msg.ok ? "text-go" : "text-stop"}`}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

export function PersonalizeSwitch({ on, onChange, gemini = false }: { on: boolean; onChange?: (v: boolean) => void; gemini?: boolean }) {
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <p id="dung-ho-so" className="text-lg font-bold text-ink">
          Dùng hồ sơ khi tư vấn
        </p>
        <p className="mt-0.5 text-base leading-relaxed text-ink-2">
          Khi bạn hỏi kiểu “cần mua tai nghe dưới 1 triệu”, TuTin gửi kèm giới tính, tuổi, số đo, sở thích cho {gemini ? "Google Gemini" : "mô hình AI"} để chọn món hợp hơn. Hồ sơ không lưu trên máy chủ và
          không nằm trong kết quả chia sẻ.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="dung-ho-so"
        onClick={() => onChange?.(!on)}
        className="-mt-1 flex h-12 w-16 shrink-0 items-center justify-center rounded-full"
      >
        {/* Vùng chạm 48px, công tắc vẽ bên trong 32px. */}
        <span aria-hidden className={`relative h-8 w-14 rounded-full transition-colors ${on ? "bg-brand" : "bg-line-strong"}`}>
          <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${on ? "left-7" : "left-1"}`} />
        </span>
      </button>
    </div>
  );
}

export function ProfileView({ profile, personalize, gemini = false }: { profile: Profile | undefined; personalize: boolean; gemini?: boolean }) {
  const [cleared, setCleared] = useState(false);
  const [msg, setMsg] = useState<Msg>();
  const summary = profile ? profileSummary(profile) : "";
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-navy text-white">
          <IconUser className="size-7" />
        </span>
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.03em] text-ink">Hồ sơ của tôi</h1>
          <p className="text-lg leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{summary || "Điền vài số đo để TuTin gợi ý size và tư vấn món hợp bạn."}</p>
        </div>
      </div>

      <section aria-labelledby="hs-so-do" className={`${card} flex flex-col gap-4 p-5 sm:p-7`}>
        <div>
          <h2 id="hs-so-do" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
            Số đo và sở thích
          </h2>
          <p className="mt-1 text-base leading-relaxed text-ink-3">Chỉ lưu trên máy này. Bỏ trống ô nào cũng được.</p>
        </div>
        <ProfileForm key={profile ? "co" : "chua"} p={profile} msg={msg} onMsg={setMsg} />
      </section>

      <section className={`${card} p-5 sm:p-7`}>
        <PersonalizeSwitch on={personalize} onChange={setPersonalize} gemini={gemini} />
      </section>

      <Link href="/ngan-sach" className={`${card} group flex items-center gap-4 p-5 transition-shadow hover:shadow-lg`}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
          <IconWallet className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold text-ink">Ngân sách mua sắm</span>
          <span className="block text-base text-ink-2">Đặt hạn mức tháng, ghi khoản đã mua.</span>
        </span>
      </Link>

      <section className="flex flex-col gap-3 rounded-lg border-2 border-stop-line p-5">
        <h2 className="text-lg font-extrabold text-ink">Dữ liệu trên máy này</h2>
        <p className="text-base leading-relaxed text-ink-2">Hồ sơ, ngân sách và các khoản đã mua chỉ nằm trong trình duyệt này. Đổi máy hay xóa dữ liệu trình duyệt thì mất.</p>
        {cleared && !profile ? (
          <p role="status" className="text-base font-semibold text-go">
            Đã xóa dữ liệu trên máy.
          </p>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("Xóa hồ sơ, ngân sách và các khoản đã mua trên máy này?")) return;
              clearProfile();
              clearBudgetData();
              setMsg(undefined);
              setCleared(true);
            }}
            className="inline-flex min-h-12 items-center self-start rounded-full border-2 border-stop-line px-5 text-base font-bold text-stop transition-colors hover:bg-stop-soft"
          >
            Xóa dữ liệu trên máy
          </button>
        )}
      </section>
    </div>
  );
}

const subscribeNoop = () => () => {};

/** gemini: máy chủ chạy Gemini – ghi rõ hồ sơ gửi cho Google khi tư vấn. */
export function ProfilePage({ gemini = false, family = false }: { gemini?: boolean; family?: boolean }) {
  const profile = useProfile();
  const personalize = usePersonalize();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  return (
    <BuyerFrame active="ho_so" family={family} showTitle={false}>
      <div className="flex w-full max-w-3xl flex-col">
        {mounted ? <ProfileView profile={profile} personalize={personalize} gemini={gemini} /> : <p className="py-16 text-center text-lg text-ink-3">Đang mở hồ sơ…</p>}
      </div>
    </BuyerFrame>
  );
}
