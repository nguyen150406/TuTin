"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { profileBrief, type Profile } from "@/lib/personal/profile";
import { setPersonalize, usePersonalize, useProfile } from "@/lib/ui/profile";
import { IconUser } from "../icons";

// Dòng trạng thái hồ sơ trên ô hỏi Tư vấn (03/12): người dùng thấy TuTin sẽ dùng gì trong hồ sơ trước khi hỏi.

const link = "inline-flex min-h-12 shrink-0 items-center rounded-full px-4 text-base font-bold text-brand-ink transition-colors hover:bg-white";

export function ProfileInUseView({ profile, on, onEnable }: { profile: Profile | undefined; on: boolean; onEnable: () => void }) {
  const brief = profile ? profileBrief(profile) : "";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-brand-soft py-1.5 pl-3 pr-1.5">
      <IconUser className="size-5 shrink-0 text-brand" />
      <p className="min-w-0 flex-1 py-1.5 text-base leading-snug text-ink-2">
        {!on ? (
          "Đang tắt dùng hồ sơ khi tư vấn."
        ) : brief ? (
          <>
            <span className="font-bold text-ink">Đang dùng hồ sơ:</span> {brief}
          </>
        ) : (
          "Chưa có hồ sơ. Thêm vài số đo để TuTin chọn đúng size, đúng gu."
        )}
      </p>
      {!on ? (
        <button type="button" onClick={onEnable} className={link}>
          Bật lại
        </button>
      ) : (
        <Link href="/ho-so" className={link}>
          {brief ? "Sửa" : "Thêm hồ sơ"}
        </Link>
      )}
    </div>
  );
}

const subscribeNoop = () => () => {};

/** Hồ sơ nằm trong localStorage: chỉ hiện sau khi trang chạy trên trình duyệt để không nháy sai trạng thái. */
export function ProfileInUse() {
  const profile = useProfile();
  const on = usePersonalize();
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  if (!mounted) return null;
  return <ProfileInUseView profile={profile} on={on} onEnable={() => setPersonalize(true)} />;
}
