"use client";

import { ArrowRight, Bot, Download, FileSpreadsheet, History, Loader2, Lock, Shuffle, Undo2, Unlock, Upload } from "lucide-react";
import { useState } from "react";
import type { AllocPlanRes, AllocRes, AllocRunRow } from "@/lib/ban-hang/api-types";
import { api, uploadTooBig, useApi } from "./api";
import { ChannelChip, dateTimeVi, dec, ErrorBox, Kpi, ScrollHint, Spinner, TONE } from "./ui";

// Chia tồn kho giữa các sàn: mỗi sàn một hạn mức, trợ lý chia lại theo tốc độ bán (code tính), ghi nhật ký có hoàn tác.
// TuTin chưa ghi thẳng vào sàn → người bán tải file cho từng sàn, hoặc tải lên file mẫu của sàn để TuTin điền số.

const TRIGGER: Record<string, string> = { tu_dong: "Tự động sau đơn mới / nhập file", lich: "Tự động theo lịch", tay: "Bạn bấm chia lại", tro_ly: "Theo lệnh cho Trợ lý AI" };
type Settings = AllocPlanRes["settings"];
const qtyText = (r: Record<string, number>, names: Map<string, string>) =>
  Object.entries(r)
    .map(([c, q]) => `${names.get(c) ?? c} ${q}`)
    .join(" · ") || "chưa chia";

export function StockAllocPanel({ onChanged }: { onChanged?: () => void }) {
  const q = useApi<AllocRes>("/phan-bo");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [onlyChange, setOnlyChange] = useState(true);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return <Spinner label="Trợ lý đang tính hạn mức từng sàn…" />;
  const { plan, runs } = q.data;
  const names = new Map(plan.channels.map((c) => [c.channel as string, c.name]));
  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ tone: "trust", text });
      q.reload();
      onChanged?.();
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const saveSettings = (s: Settings, note?: string) => run("settings", async () => (await api("/phan-bo/cai-dat", { method: "PUT", body: s }), note));
  const apply = () =>
    run("apply", async () => {
      const r = await api<{ run: AllocRunRow | null }>("/phan-bo", { body: {} });
      return r.run ? `Đã chia lại ${r.run.changes.length} sản phẩm, chuyển ${r.run.moved_units} món giữa các sàn. Tải file bên dưới để đưa số mới lên từng sàn.` : "Các sàn đang đủ hàng tương đương nhau – chưa cần chia lại.";
    });
  const items = onlyChange && plan.summary.changed ? plan.items.filter((i) => i.change) : plan.items;
  const latest = runs.find((r) => !r.undone_at);

  if (!plan.channels.length)
    return (
      <section className="card p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <Shuffle size={18} aria-hidden /> Chia tồn kho giữa các sàn
        </h2>
        <p className="mt-2 text-sm text-ink-soft">Chưa có đơn từ sàn nào trong 8 tuần qua. Nhập file đơn hàng của các sàn để trợ lý biết sàn nào bán nhanh, sàn nào bán chậm.</p>
      </section>
    );

  return (
    <section className="card overflow-hidden" aria-labelledby="alloc-title">
      <div className="flex flex-wrap items-start gap-3 p-5 pb-3">
        <div className="mr-auto max-w-3xl">
          <h2 id="alloc-title" className="flex items-center gap-2 font-bold">
            <Shuffle size={18} aria-hidden /> Chia tồn kho giữa các sàn
            <span className="rounded-full bg-gradient-to-r from-[#0b74c4] to-[#7a4fa3] px-1.5 text-[10px] text-white">Trợ lý</span>
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
            Kho thật chỉ có một nhưng mỗi sàn hiện một con số và số liệu từ sàn về chậm, nên mỗi sàn có một <b>hạn mức</b> để không bán quá số hàng có. Trợ lý chuyển hạn mức từ sàn bán chậm sang sàn bán chạy trước khi hết hàng. {plan.method}
          </p>
        </div>
        <button type="button" className="btn-primary !py-2" disabled={Boolean(busy) || !plan.summary.changed} onClick={apply}>
          {busy === "apply" ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Shuffle size={15} aria-hidden />} Chia lại ngay{plan.summary.changed ? ` (${plan.summary.changed})` : ""}
        </button>
      </div>

      <SettingsBar key={JSON.stringify(plan.settings)} settings={plan.settings} channels={plan.channels} busy={busy === "settings"} onSave={saveSettings} />

      <div className="grid grid-cols-2 gap-3 px-5 py-3 @2xl:grid-cols-4">
        <Kpi label="Sản phẩm đang chia" value={plan.summary.skus} />
        <Kpi label="Cần chia lại" value={plan.summary.changed} />
        <Kpi label="Món cần chuyển giữa các sàn" value={plan.summary.moved_units} />
        <Kpi label="Chế độ" value={<span className="text-lg">{plan.settings.auto ? "Tự động" : "Chỉ đề xuất"}</span>} sub={<span className="text-xs text-ink-mute">{plan.settings.auto ? "chạy khi có đơn mới, nhập file, theo lịch" : "trợ lý chỉ đề xuất, bạn bấm mới chia"}</span>} />
      </div>
      {msg && (
        <div className={`mx-5 mb-3 rounded-2xl border p-3 text-sm ${TONE[msg.tone]}`} role="status">
          {msg.text}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-5 pb-2">
        <h3 className="text-sm font-bold">Hạn mức từng sàn</h3>
        {plan.summary.changed > 0 && (
          <label className="flex items-center gap-2 text-xs text-ink-soft">
            <input type="checkbox" checked={onlyChange} onChange={(e) => setOnlyChange(e.target.checked)} /> Chỉ sản phẩm cần chia lại
          </label>
        )}
      </div>
      <div className="relative overflow-x-auto">
        <ScrollHint />
        <table className="w-full min-w-[920px] text-left text-sm">
          <caption className="sr-only">Hạn mức tồn kho từng sàn và đề xuất chia lại</caption>
          <thead className="bg-cream text-xs text-ink-mute">
            <tr>
              <th scope="col" className="p-3">
                Sản phẩm
              </th>
              <th scope="col" className="p-3 text-right">
                Kho / giữ lại
              </th>
              {plan.channels.map((c) => (
                <th key={c.channel} scope="col" className="p-3">
                  <ChannelChip channel={c.channel} name={c.name} />
                </th>
              ))}
              <th scope="col" className="p-3">
                <span className="sr-only">Khóa</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.slice(0, 80).map((i) => (
              <tr key={i.sku} className={`border-t border-line align-top ${i.change ? "bg-[#fffaf0]" : ""}`}>
                <td className="min-w-[240px] p-3">
                  <b>{i.name}</b>
                  <span className="block font-mono text-xs text-ink-mute">{i.sku}</span>
                  {i.reason && <span className="mt-1.5 block max-w-[320px] text-xs leading-relaxed text-ink-soft">{i.reason}</span>}
                </td>
                <td className="p-3 text-right tabular-nums">
                  {i.stock}
                  <span className="block text-xs text-ink-mute">giữ {i.reserve}</span>
                </td>
                {plan.channels.map((ch) => {
                  const c = i.channels.find((x) => x.channel === ch.channel);
                  if (!c) return <td key={ch.channel} className="p-3 text-ink-mute">—</td>;
                  const moving = i.change && !c.locked && c.current !== c.target;
                  return (
                    <td key={ch.channel} className="p-3 whitespace-nowrap tabular-nums">
                      <span className="flex items-center gap-1">
                        <span className={moving ? "text-ink-mute line-through" : "font-semibold"}>{c.current ?? "—"}</span>
                        {moving && (
                          <>
                            <ArrowRight size={13} className="text-brand" aria-label="thành" />
                            <b className={c.target > (c.current ?? 0) ? "text-[#047857]" : "text-danger"}>{c.target}</b>
                          </>
                        )}
                        {c.locked && <Lock size={12} className="text-ink-mute" aria-label="đã khóa" />}
                      </span>
                      <span className="block text-xs text-ink-mute">
                        {dec(c.velocity)}/ngày · {moving ? (c.cover_after == null ? "chưa bán" : `đủ ${c.cover_after} ngày`) : c.cover_before == null ? (c.velocity ? "—" : "chưa bán") : `đủ ${c.cover_before} ngày`}
                      </span>
                    </td>
                  );
                })}
                <td className="p-3">
                  <button
                    type="button"
                    className="btn-ghost !p-1.5"
                    disabled={Boolean(busy)}
                    title={i.locked ? "Mở khóa: cho trợ lý chia lại sản phẩm này" : "Khóa: trợ lý không đụng tới sản phẩm này"}
                    aria-label={i.locked ? `Mở khóa ${i.name}` : `Khóa ${i.name}`}
                    onClick={() => saveSettings({ ...plan.settings, locked_skus: i.locked ? plan.settings.locked_skus.filter((s) => s !== i.sku) : [...plan.settings.locked_skus, i.sku] }, i.locked ? `Đã mở khóa ${i.name}.` : `Đã khóa ${i.name} – trợ lý sẽ không chia lại sản phẩm này.`)}
                  >
                    {i.locked ? <Unlock size={15} aria-hidden /> : <Lock size={15} aria-hidden />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ExportBlock plan={plan} />
      <RunLog runs={runs} names={names} latestId={latest?.id ?? null} busy={busy === "undo"} onUndo={(id) => run("undo", async () => (await api("/phan-bo/hoan-tac", { body: { run_id: id } }), "Đã hoàn tác: hạn mức các sàn trở về như trước lần chia đó."))} />
    </section>
  );
}

function SettingsBar({ settings, channels, busy, onSave }: { settings: Settings; channels: AllocPlanRes["channels"]; busy: boolean; onSave: (s: Settings, note?: string) => void }) {
  const [s, setS] = useState(settings);
  const dirty = s.reserve_pct !== settings.reserve_pct || s.min_per_channel !== settings.min_per_channel;
  return (
    <div className="mx-5 flex flex-wrap items-end gap-4 rounded-2xl bg-cream p-3 text-sm">
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={settings.auto} disabled={busy} onChange={(e) => onSave({ ...settings, auto: e.target.checked }, e.target.checked ? "Đã bật tự động: trợ lý tự chia lại khi có đơn mới, nhập file và theo lịch." : "Đã tắt tự động: trợ lý chỉ đề xuất, bạn bấm mới chia.")} />
        <Bot size={15} aria-hidden /> Trợ lý tự chia lại
      </label>
      <div>
        <label className="label" htmlFor="alloc-res">
          Giữ lại trong kho (%)
        </label>
        <input id="alloc-res" className="input !w-20 !py-1.5" type="number" min={0} max={50} value={s.reserve_pct} onChange={(e) => setS({ ...s, reserve_pct: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} />
      </div>
      <div>
        <label className="label" htmlFor="alloc-min">
          Tối thiểu mỗi sàn
        </label>
        <input id="alloc-min" className="input !w-20 !py-1.5" type="number" min={0} max={50} value={s.min_per_channel} onChange={(e) => setS({ ...s, min_per_channel: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} />
      </div>
      {dirty && (
        <button type="button" className="btn-outline !py-1.5" disabled={busy} onClick={() => onSave({ ...settings, reserve_pct: s.reserve_pct, min_per_channel: s.min_per_channel }, "Đã lưu cài đặt – đề xuất đã tính lại.")}>
          Lưu
        </button>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-ink-mute">Khóa sàn:</span>
        {channels.map((c) => {
          const locked = settings.locked_channels.includes(c.channel);
          return (
            <button
              key={c.channel}
              type="button"
              disabled={busy}
              aria-pressed={locked}
              className={`chip border ${locked ? TONE.warn : "border-line bg-white text-ink-soft"}`}
              onClick={() => onSave({ ...settings, locked_channels: locked ? settings.locked_channels.filter((x) => x !== c.channel) : [...settings.locked_channels, c.channel] }, locked ? `Đã mở khóa ${c.name}.` : `Đã khóa ${c.name} – trợ lý giữ nguyên số trên sàn này.`)}
            >
              {locked ? <Lock size={12} aria-hidden /> : <Unlock size={12} aria-hidden />} {c.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type FillSummary = { sheet: string; header_row: number; sku_header: string; stock_header: string; updated: number; unchanged: number; missing_skus: string[]; unknown_count: number };

function ExportBlock({ plan }: { plan: AllocPlanRes }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<{ ch: string; ok: boolean; text: string } | null>(null);
  const fill = async (ch: string, name: string, file: File) => {
    setBusy(ch);
    setRes(null);
    try {
      const big = uploadTooBig(file);
      if (big) throw new Error(big);
      const content = await new Promise<string>((ok, bad) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(",")[1] ?? "");
        r.onerror = () => bad(new Error("Không đọc được file."));
        r.readAsDataURL(file);
      });
      const resp = await fetch("/api/ban-hang/phan-bo/dien-mau", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kenh: ch, file: { name: file.name, content } }), cache: "no-store" });
      if (!resp.ok) throw new Error(((await resp.json().catch(() => ({}))) as { message?: string }).message || (resp.status === 413 ? "File quá lớn để gửi lên máy chủ – xóa bớt sheet / dòng không cần rồi thử lại." : "Không điền được file."));
      const sum = JSON.parse(decodeURIComponent(resp.headers.get("X-TuTin-Ket-Qua") ?? "%7B%7D")) as FillSummary;
      const blob = await resp.blob();
      const fname = /filename="([^"]+)"/.exec(resp.headers.get("Content-Disposition") ?? "")?.[1] ?? `ton-kho-${ch}.xlsx`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setRes({
        ch,
        ok: true,
        text: `${name}: đã điền cột “${sum.stock_header}” theo cột “${sum.sku_header}” (sheet ${sum.sheet}, tiêu đề ở dòng ${sum.header_row}) – ${sum.updated} dòng đổi số, ${sum.unchanged} dòng giữ nguyên.${sum.missing_skus.length ? ` Không thấy trong file: ${sum.missing_skus.slice(0, 6).join(", ")}${sum.missing_skus.length > 6 ? "…" : ""}.` : ""} Mở file kiểm lại rồi tải lên trang cập nhật hàng loạt của ${name}.`,
      });
    } catch (e) {
      setRes({ ch, ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="border-t border-line p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <FileSpreadsheet size={16} aria-hidden /> Đưa số mới lên từng sàn
      </h3>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
        TuTin chưa được sàn cấp quyền ghi thẳng vào gian hàng. Cách nhanh nhất: tải <b>file mẫu cập nhật hàng loạt</b> từ trang quản lý người bán của sàn, tải lên đây – TuTin điền số tồn mới vào đúng cột, đúng dòng SKU và giữ nguyên mọi thứ khác. Chưa có file mẫu thì tải file đơn giản (SKU + số mới).
      </p>
      <div className="mt-3 grid gap-2 @2xl:grid-cols-2">
        {plan.channels.map((c) => (
          <div key={c.channel} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-3">
            <ChannelChip channel={c.channel} name={c.name} />
            <span className="mr-auto" />
            <a className="btn-ghost !py-1.5 text-xs" href={`/api/ban-hang/phan-bo/xuat?kenh=${c.channel}`} download>
              <Download size={14} aria-hidden /> File đơn giản
            </a>
            <label className={`btn-outline !py-1.5 text-xs ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
              {busy === c.channel ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Upload size={14} aria-hidden />} Điền vào file mẫu của sàn
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) fill(c.channel, c.name, f);
                }}
              />
            </label>
          </div>
        ))}
      </div>
      {res && (
        <p className={`mt-3 rounded-2xl border p-3 text-sm ${TONE[res.ok ? "trust" : "danger"]}`} role="status">
          {res.text}
        </p>
      )}
    </div>
  );
}

function RunLog({ runs, names, latestId, busy, onUndo }: { runs: AllocRunRow[]; names: Map<string, string>; latestId: string | null; busy: boolean; onUndo: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!runs.length) return null;
  return (
    <div className="border-t border-line p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold">
        <History size={16} aria-hidden /> Nhật ký trợ lý
      </h3>
      <ul className="mt-2 divide-y divide-line text-sm">
        {runs.map((r) => (
          <li key={r.id} className={`py-2 ${r.undone_at ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="mr-auto text-left" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                <b>
                  Chia lại {r.changes.length} sản phẩm · {r.moved_units} món
                </b>
                <span className="block text-xs text-ink-mute">
                  {dateTimeVi(r.created_at)} · {TRIGGER[r.trigger] ?? r.trigger}
                  {r.undone_at ? " · đã hoàn tác" : ""}
                </span>
              </button>
              {r.id === latestId && (
                <button type="button" className="btn-ghost !py-1 text-xs" disabled={busy} onClick={() => onUndo(r.id)}>
                  {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Undo2 size={13} aria-hidden />} Hoàn tác
                </button>
              )}
            </div>
            {open === r.id && (
              <ul className="mt-2 space-y-1.5 rounded-2xl bg-cream p-3 text-xs">
                {r.changes.map((c) => (
                  <li key={c.sku}>
                    <b>{c.name}</b>: {qtyText(c.before, names)} → <b>{qtyText(c.after, names)}</b>
                    <span className="block text-ink-mute">{c.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
