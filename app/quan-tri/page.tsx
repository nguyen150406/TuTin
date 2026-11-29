import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listRecent } from "@/lib/check/admin";

// Trang quản trị (SAA-49): 50 lượt kiểm gần nhất. proxy.ts đòi mật khẩu (HTTP Basic) trước khi tới đây.

export const metadata: Metadata = { title: "Quản trị – TuTin", robots: { index: false } };

const fmtTime = (d: Date) => d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

async function Rows() {
  await connection();
  const rows = await listRecent();
  if (!rows) return <p className="text-lg text-ink-2">Chưa cấu hình DATABASE_URL: không có nhật ký để xem.</p>;
  if (!rows.length) return <p className="text-lg text-ink-2">Chưa có lượt kiểm nào.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[720px] text-left text-base">
        <thead className="border-b border-line text-sm text-ink-3">
          <tr>
            <th className="px-4 py-3 font-semibold">Lúc</th>
            <th className="px-4 py-3 font-semibold">Đầu vào</th>
            <th className="px-4 py-3 font-semibold">Trạng thái</th>
            <th className="px-4 py-3 text-right font-semibold">Giây</th>
            <th className="px-4 py-3 text-right font-semibold">Vòng</th>
            <th className="px-4 py-3 text-right font-semibold">Token vào / ra</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-paper">
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-2">{fmtTime(r.created_at)}</td>
              <td className="max-w-[320px] px-4 py-3">
                <Link href={`/quan-tri/${r.id}`} className="line-clamp-2 font-medium text-brand-ink underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                  {r.input}
                </Link>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-ink-2">
                {r.verdict ?? r.status}
                {r.cached ? " · cache" : ""}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{r.duration_ms != null ? (r.duration_ms / 1000).toFixed(1) : "—"}</td>
              <td className="px-4 py-3 text-right tabular-nums">{r.rounds ?? "—"}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{r.tokens_in != null ? `${r.tokens_in} / ${r.tokens_out ?? 0}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 py-10">
      <h1 className="text-[1.75rem] font-extrabold tracking-[-0.02em] text-ink">Nhật ký lượt kiểm</h1>
      <Suspense fallback={<p className="text-lg text-ink-3">Đang tải…</p>}>
        <Rows />
      </Suspense>
    </main>
  );
}
