import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { loadDetail } from "@/lib/check/admin";

// Chi tiết một lượt kiểm (SAA-49): nhật ký vòng model (trace), các bước đã phát cho người dùng, kết quả JSON.

export const metadata: Metadata = { title: "Lượt kiểm – Quản trị TuTin", robots: { index: false } };

async function Detail({ params }: { params: PageProps<"/quan-tri/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  const row = await loadDetail(id);
  if (!row) return <p className="text-lg text-ink-2">Không tìm thấy lượt kiểm này.</p>;
  const steps = row.events.filter((e) => e.event === "step");
  return (
    <>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface p-5 text-base">
        <dt className="text-ink-3">Đầu vào</dt>
        <dd className="break-all text-ink">{row.input}</dd>
        {row.answer && (
          <>
            <dt className="text-ink-3">Trả lời câu hỏi</dt>
            <dd className="text-ink">{row.answer}</dd>
          </>
        )}
        <dt className="text-ink-3">Trạng thái</dt>
        <dd className="text-ink">{row.verdict ?? row.status}</dd>
        <dt className="text-ink-3">Thời gian · vòng · token</dt>
        <dd className="tabular-nums text-ink">
          {row.duration_ms != null ? `${(row.duration_ms / 1000).toFixed(1)} giây` : "—"} · {row.rounds ?? "—"} vòng · {row.tokens_in ?? 0} / {row.tokens_out ?? 0}
        </dd>
        <dt className="text-ink-3">Trang chia sẻ</dt>
        <dd>
          <Link href={`/r/${row.id}`} className="font-medium text-brand-ink underline underline-offset-4">
            /r/{row.id}
          </Link>
        </dd>
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-ink">Nhật ký agent</h2>
        {row.trace?.length ? (
          <ol className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5 font-mono text-sm leading-6 text-ink">
            {row.trace.map((t, i) => (
              <li key={i} className={t.startsWith("lỗi") ? "text-stop" : undefined}>
                {t}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-base text-ink-2">Không có (kết quả lấy từ cache hoặc lượt chưa chạy model).</p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-ink">Các bước người dùng thấy ({steps.length})</h2>
        <ol className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5 text-base">
          {steps.map((e, i) =>
            e.event === "step" ? (
              <li key={i} className="flex gap-3">
                <span className={`w-16 shrink-0 text-sm font-semibold ${e.data.status === "error" ? "text-stop" : "text-ink-3"}`}>{e.data.status}</span>
                <span className="min-w-0 text-ink">
                  {e.data.label}
                  {e.data.detail ? <span className="text-ink-3"> – {e.data.detail}</span> : null}
                </span>
              </li>
            ) : null,
          )}
        </ol>
      </section>

      {row.result && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold text-ink">Kết quả (JSON)</h2>
          <pre className="max-h-[480px] overflow-auto rounded-2xl border border-line bg-surface p-5 text-sm leading-6 text-ink">{JSON.stringify(row.result, null, 2)}</pre>
        </section>
      )}
    </>
  );
}

export default function Page({ params }: PageProps<"/quan-tri/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 py-10">
      <Link href="/quan-tri" className="self-start text-base font-semibold text-brand-ink underline underline-offset-4">
        ← Tất cả lượt kiểm
      </Link>
      <Suspense fallback={<p className="text-lg text-ink-3">Đang tải…</p>}>
        <Detail params={params} />
      </Suspense>
    </main>
  );
}
