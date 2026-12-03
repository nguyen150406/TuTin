"use client";

import { AlertOctagon, AlertTriangle, Camera, CheckCircle2, ClipboardCopy, Download, ImagePlus, Info, Loader2, Save, Sparkles, Trash2, Video, Wand2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { checkListing, TITLE_MAX } from "@/lib/ban-hang/listing-rules";
import type { ListingsRes } from "@/lib/ban-hang/api-types";
import { api, useApi } from "./api";
import { channelColor, ErrorBox, Fold, Spinner, TONE, vnd } from "./ui";

// Đăng sản phẩm mới: ảnh + vài thông tin → AI soạn niêm yết và bản riêng từng sàn → người bán sửa, lưu → xuất Excel
// đăng hàng loạt. AI không tự đăng lên sàn: người bán tải file vào công cụ đăng hàng loạt của sàn.

const CHS = [
  ["shopee", "Shopee"],
  ["tiktok", "TikTok Shop"],
  ["lazada", "Lazada"],
  ["tiki", "Tiki"],
] as const;
type Ch = (typeof CHS)[number][0];
type Version = { title: string; description: string; hashtags: string[] };
type Draft = {
  recognized: boolean;
  product_type: string;
  brand: string;
  category: string;
  sku_suggestion: string;
  short_description: string;
  highlights: string[];
  description: string;
  attributes: { name: string; value: string; source: string }[];
  usage_instructions: string[];
  search_keywords: string[];
  needs_confirmation: string[];
  confidence: string;
  channels: Partial<Record<Ch, Version>>;
};
const SEV: Record<string, { tone: string; label: string; Icon: typeof AlertTriangle }> = {
  CRITICAL: { tone: "crit", label: "Nghiêm trọng", Icon: AlertOctagon },
  HIGH: { tone: "danger", label: "Cao", Icon: AlertOctagon },
  MEDIUM: { tone: "warn", label: "Trung bình", Icon: AlertTriangle },
  LOW: { tone: "info", label: "Nhẹ", Icon: Info },
};

/** Thu nhỏ ảnh trên trình duyệt: bản gửi AI (≤ 1024px) và bản lưu (≤ 360px). */
export async function shrink(file: File, max: number, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Không đọc được ảnh"));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const num = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(/\D/g, "")));

export function ListingStudio({ onMakeVideo }: { onMakeVideo: (sku: string) => void }) {
  const saved = useApi<ListingsRes>("/niem-yet");
  const [img, setImg] = useState<{ ai: string; thumb: string } | null>(null);
  const [hints, setHints] = useState({ name: "", brand: "", price: "", cost: "", stock: "", notes: "" });
  const [chs, setChs] = useState<Ch[]>(["shopee", "tiktok", "lazada", "tiki"]);
  const [busy, setBusy] = useState<"gen" | "save" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ mode: string; draft: Draft } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sku, setSku] = useState("");
  const [tab, setTab] = useState<Ch>("shopee");
  const [ok, setOk] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr("Chọn ảnh JPG, PNG hoặc WebP.");
    setErr(null);
    setImg({ ai: await shrink(f, 1024), thumb: await shrink(f, 360, 0.8) });
  };
  const generate = async () => {
    setBusy("gen");
    setErr(null);
    setOk(null);
    try {
      const body = {
        image: img ? { mimeType: "image/jpeg", data: img.ai.slice(img.ai.indexOf(",") + 1) } : null,
        hints: { name: hints.name || undefined, brand: hints.brand || undefined, price_vnd: num(hints.price), notes: hints.notes || undefined },
        channels: chs,
      };
      const r = await api<{ mode: string; draft: Draft }>("/niem-yet/tao", { body });
      setRes(r);
      setDraft(r.draft);
      setSku(r.draft.sku_suggestion);
      setTab(chs[0]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const setVersion = (c: Ch, patch: Partial<Version>) => draft && setDraft({ ...draft, channels: { ...draft.channels, [c]: { ...draft.channels[c]!, ...patch } } });
  const checks = useMemo(() => Object.fromEntries(Object.entries(draft?.channels ?? {}).map(([c, v]) => [c, checkListing(v!)])), [draft]);
  const blocking = Object.values(checks).some((c) => c.blocking);
  const save = async () => {
    if (!draft) return;
    setBusy("save");
    setErr(null);
    try {
      await api("/niem-yet", { body: { sku: sku.trim(), price_vnd: num(hints.price) ?? null, cost_vnd: num(hints.cost) ?? null, stock: num(hints.stock) ?? null, image: img?.thumb ?? null, draft } });
      setOk(`Đã lưu sản phẩm ${sku}. Sản phẩm cũng đã có trong Tồn kho; xuất file đăng hàng loạt ở danh sách bên dưới.`);
      saved.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const copy = async (k: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(k);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* trình duyệt chặn clipboard */
    }
  };
  const v = draft?.channels[tab];
  const chk = checks[tab];

  return (
    <div className="space-y-5">
      <Fold id="listing-new" title="Đăng sản phẩm mới bằng AI" defaultOpen>
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#0b74c4] to-[#7a4fa3] text-white">
            <Wand2 size={22} aria-hidden />
          </span>
          <div className="min-w-[260px] flex-1">
            <h2 className="text-lg font-bold">Đăng sản phẩm mới bằng AI</h2>
            <p className="mt-1 text-sm text-ink-soft">Chụp ảnh sản phẩm, nhập vài thông tin. AI viết tiêu đề, mô tả, thuộc tính, hướng dẫn dùng – <b>mỗi sàn một bản đúng văn phong</b> – và kiểm từ ngữ dễ bị sàn phạt. Bạn sửa, lưu, rồi tải file Excel để đăng hàng loạt lên từng sàn.</p>
          </div>
        </div>
        <div className="grid gap-5 @3xl:grid-cols-[280px_1fr]">
          <div>
            <button
              type="button"
              onClick={() => file.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void pick(e.dataTransfer.files[0]);
              }}
              className="grid aspect-square w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-cream text-sm text-ink-soft hover:border-brand/40"
              aria-label="Chọn ảnh sản phẩm"
            >
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img.thumb} alt="Ảnh sản phẩm" className="h-full w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-2 p-4 text-center">
                  <ImagePlus size={30} className="text-ink-mute" aria-hidden />
                  Chụp hoặc chọn ảnh sản phẩm
                  <span className="text-xs text-ink-mute">Ảnh rõ, nền gọn, thấy được bao bì / nhãn càng tốt</span>
                </span>
              )}
            </button>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            <p className="mt-2 text-sm text-ink-mute">Ảnh và thông tin bạn nhập được gửi cho Google Gemini để viết nội dung.</p>
            {img && (
              <button type="button" className="btn-ghost mt-2 w-full !py-1.5 text-xs" onClick={() => setImg(null)}>
                <Camera size={13} aria-hidden /> Đổi ảnh khác
              </button>
            )}
          </div>
          <div className="space-y-3">
            <div className="grid gap-3 @xl:grid-cols-2">
              {(
                [
                  ["name", "Tên / loại sản phẩm", "VD: Bình gốm men lam vẽ tay 30cm"],
                  ["brand", "Thương hiệu (nếu có)", "VD: Gốm Minh Long"],
                ] as const
              ).map(([k, l, ph]) => (
                <div key={k}>
                  <label className="label" htmlFor={`h-${k}`}>
                    {l}
                  </label>
                  <input id={`h-${k}`} className="input" value={hints[k]} placeholder={ph} onChange={(e) => setHints({ ...hints, [k]: e.target.value })} />
                </div>
              ))}
            </div>
            <div className="grid gap-3 @xl:grid-cols-3">
              {(
                [
                  ["price", "Giá bán (đ)"],
                  ["cost", "Giá vốn (đ)"],
                  ["stock", "Số lượng có sẵn"],
                ] as const
              ).map(([k, l]) => (
                <div key={k}>
                  <label className="label" htmlFor={`h-${k}`}>
                    {l}
                  </label>
                  <input id={`h-${k}`} className="input" inputMode="numeric" value={hints[k]} onChange={(e) => setHints({ ...hints, [k]: e.target.value.replace(/\D/g, "") })} />
                </div>
              ))}
            </div>
            <div>
              <label className="label" htmlFor="h-notes">
                Thông tin thêm (chất liệu, kích thước, điểm muốn nhấn mạnh…)
              </label>
              <textarea id="h-notes" rows={2} className="input" value={hints.notes} onChange={(e) => setHints({ ...hints, notes: e.target.value })} placeholder="VD: gốm Bát Tràng, men lam vẽ tay, cao 30cm, dùng cắm hoa hoặc trang trí" />
            </div>
            <div>
              <p className="label">Đăng lên sàn nào</p>
              <div className="flex flex-wrap gap-2">
                {CHS.map(([k, n]) => {
                  const on = chs.includes(k);
                  return (
                    <button key={k} type="button" aria-pressed={on} onClick={() => setChs(on ? chs.filter((x) => x !== k) : [...chs, k])} className={`chip border !px-3.5 !py-2 text-sm ${on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-ink-soft"}`}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: channelColor(k) }} aria-hidden /> {n} {on && <CheckCircle2 size={13} aria-hidden />}
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="button" className="btn-primary" disabled={busy !== null || !chs.length || (!img && !hints.name.trim())} onClick={generate}>
              {busy === "gen" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />} {busy === "gen" ? "AI đang xem ảnh và viết…" : "AI soạn niêm yết"}
            </button>
            {!img && !hints.name.trim() && <p className="text-xs text-ink-mute">Cần ảnh hoặc tên sản phẩm.</p>}
          </div>
        </div>
        {err && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {err}
          </p>
        )}
      </section>
      </Fold>

      {draft && res && (
        <Fold id="listing-draft" title="Bản nháp sản phẩm" defaultOpen>
        <section className="card space-y-4 p-5" aria-labelledby="draft-h">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="draft-h" className="font-bold">
              Bản nháp {res.mode === "ai" ? "do AI soạn" : "tự động (AI tạm không dùng được)"} · {draft.product_type || "sản phẩm"}
            </h3>
            <span className={`chip border ${draft.confidence === "high" ? TONE.trust : draft.confidence === "low" ? TONE.warn : TONE.info}`}>Độ chắc chắn: {draft.confidence === "high" ? "cao" : draft.confidence === "low" ? "thấp" : "vừa"}</span>
          </div>
          {!draft.recognized && <p className="rounded-xl bg-warn-soft p-3 text-sm text-warn">{draft.short_description}</p>}
          {draft.needs_confirmation.length > 0 && (
            <div className="rounded-xl bg-warn-soft p-3 text-sm text-warn">
              <b>Cần bạn xác nhận trước khi đăng:</b>
              <ul className="mt-1 list-disc pl-5">
                {draft.needs_confirmation.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-3 @xl:grid-cols-3">
            <div>
              <label className="label" htmlFor="d-sku">
                SKU (mã sản phẩm của shop) *
              </label>
              <input id="d-sku" className="input font-mono" value={sku} onChange={(e) => setSku(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} />
            </div>
            <div>
              <label className="label" htmlFor="d-cat">
                Danh mục gợi ý
              </label>
              <input id="d-cat" className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="d-brand">
                Thương hiệu
              </label>
              <input id="d-brand" className="input" value={draft.brand} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} />
            </div>
          </div>
          <nav className="relative flex gap-1 overflow-x-auto border-b border-line" aria-label="Phiên bản theo sàn">
            {CHS.filter(([k]) => draft.channels[k]).map(([k, n]) => (
              <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold whitespace-nowrap ${tab === k ? "border-brand text-brand" : "border-transparent text-ink-soft"}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: channelColor(k) }} aria-hidden /> {n}
                {checks[k]?.issues.some((i) => i.severity !== "LOW") && <AlertTriangle size={13} className="text-warn" aria-label="có cảnh báo" />}
              </button>
            ))}
          </nav>
          {v && (
            <div className="grid gap-4 @3xl:grid-cols-[1fr_320px]">
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="label" htmlFor="d-title">
                      Tiêu đề
                    </label>
                    <span className={`text-xs tabular-nums ${v.title.length > TITLE_MAX ? "font-bold text-danger" : "text-ink-mute"}`}>
                      {v.title.length}/{TITLE_MAX}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <input id="d-title" className="input" value={v.title} onChange={(e) => setVersion(tab, { title: e.target.value })} />
                    <button type="button" className="btn-ghost shrink-0 !px-3" onClick={() => void copy("t", v.title)} aria-label="Sao chép tiêu đề">
                      <ClipboardCopy size={14} /> {copied === "t" ? "Đã chép" : ""}
                    </button>
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="label" htmlFor="d-desc">
                      Mô tả
                    </label>
                    <button type="button" className="text-xs font-semibold text-brand" onClick={() => void copy("d", v.description.replace(/\*\*(.+?)\*\*/g, "$1"))}>
                      {copied === "d" ? "Đã chép" : "Sao chép mô tả"}
                    </button>
                  </div>
                  <textarea id="d-desc" rows={12} className="input font-[inherit] leading-relaxed" value={v.description} onChange={(e) => setVersion(tab, { description: e.target.value })} />
                </div>
                {tab === "tiktok" && (
                  <div>
                    <label className="label" htmlFor="d-tags">
                      Hashtag
                    </label>
                    <input id="d-tags" className="input" value={v.hashtags.join(" ")} onChange={(e) => setVersion(tab, { hashtags: e.target.value.split(/\s+/).filter(Boolean) })} />
                  </div>
                )}
              </div>
              <aside className="space-y-3">
                <div className="rounded-2xl border border-line p-3">
                  <p className="flex items-center justify-between text-sm font-bold">
                    Kiểm tra nội dung <span className={`chip ${chk && chk.score >= 85 ? TONE.trust : chk && chk.score >= 60 ? TONE.warn : TONE.danger} border`}>{chk?.score ?? 0}/100</span>
                  </p>
                  {chk && chk.issues.length ? (
                    <ul className="mt-2 space-y-2 text-xs">
                      {chk.issues.map((i, k) => {
                        const m = SEV[i.severity];
                        return (
                          <li key={k} className={`rounded-xl border p-2 ${TONE[m.tone]}`}>
                            <b className="flex items-center gap-1">
                              <m.Icon size={12} aria-hidden /> {m.label} · {i.field === "title" ? "tiêu đề" : "mô tả"}
                              {i.terms.length ? `: “${i.terms.join("”, “")}”` : ""}
                            </b>
                            <span className="mt-0.5 block">{i.explanation}</span>
                            <span className="mt-0.5 block opacity-80">→ {i.suggestion}</span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-2 flex items-center gap-1 text-xs text-[#047857]">
                      <CheckCircle2 size={13} aria-hidden /> Không thấy từ ngữ dễ bị phạt.
                    </p>
                  )}
                </div>
                {draft.attributes.length > 0 && (
                  <div className="rounded-2xl border border-line p-3 text-xs">
                    <p className="mb-1 text-sm font-bold">Thuộc tính</p>
                    <dl className="space-y-1">
                      {draft.attributes.map((a) => (
                        <div key={a.name} className="flex justify-between gap-2">
                          <dt className="text-ink-mute">{a.name}</dt>
                          <dd className="text-right">
                            {a.value}
                            {a.source === "inferred" && <span className="ml-1 text-warn">(đoán)</span>}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                {draft.search_keywords.length > 0 && <p className="text-xs text-ink-soft">Từ khóa: {draft.search_keywords.join(", ")}</p>}
              </aside>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <button type="button" className="btn-primary" disabled={busy !== null || !sku.trim() || blocking} onClick={save}>
              {busy === "save" ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Save size={16} aria-hidden />} Lưu sản phẩm & niêm yết
            </button>
            {blocking && <p className="text-sm text-danger">Có từ ngữ vi phạm nghiêm trọng – sửa trước khi lưu.</p>}
            {ok && (
              <p className="flex items-center gap-1 text-sm text-[#047857]" role="status">
                <CheckCircle2 size={15} aria-hidden /> {ok}
              </p>
            )}
          </div>
        </section>
        </Fold>
      )}

      <Fold id="listing-done" title="Sản phẩm đã soạn" defaultOpen>
      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">Sản phẩm đã soạn</h3>
          {(saved.data?.items.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2">
              {CHS.map(([k, n]) => (
                <a key={k} className="btn-ghost !px-3 !py-1.5 text-xs" href={`/api/ban-hang/niem-yet/xuat?kenh=${k}`}>
                  <Download size={13} aria-hidden /> Excel {n} (tất cả)
                </a>
              ))}
            </div>
          )}
        </div>
        {saved.error ? (
          <ErrorBox error={saved.error} onRetry={saved.reload} />
        ) : !saved.data ? (
          <Spinner />
        ) : saved.data.items.length ? (
          <ul className="divide-y divide-line">
            {saved.data.items.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center gap-3 py-3">
                {it.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={it.image} alt="" className="h-14 w-14 rounded-xl object-cover" />
                ) : (
                  <span className="grid h-14 w-14 place-items-center rounded-xl bg-cream text-ink-mute">
                    <ImagePlus size={20} aria-hidden />
                  </span>
                )}
                <div className="min-w-[200px] flex-1">
                  <b className="text-sm">{it.title}</b>
                  <p className="text-xs text-ink-mute">
                    <span className="font-mono">{it.sku}</span> · {vnd(it.price_vnd)} · tồn {it.stock ?? "—"} · {Object.keys(it.draft.channels ?? {}).length} sàn
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(it.draft.channels ?? {}).map((k) => (
                    <a key={k} className="chip border border-line bg-white text-ink-soft hover:text-brand" href={`/api/ban-hang/niem-yet/xuat?kenh=${k}&ids=${it.id}`} title={`Tải Excel đăng hàng loạt cho ${k}`}>
                      <Download size={11} aria-hidden /> {CHS.find(([c]) => c === k)?.[1]}
                    </a>
                  ))}
                  <button type="button" className="chip border border-brand/30 bg-brand-soft text-brand" onClick={() => onMakeVideo(it.sku)}>
                    <Video size={12} aria-hidden /> Tạo video
                  </button>
                  <button type="button" className="btn-ghost !p-1.5" aria-label={`Xóa niêm yết ${it.sku}`} onClick={async () => { if (confirm("Xóa niêm yết này? (sản phẩm trong kho vẫn giữ)")) { await api(`/niem-yet?id=${it.id}`, { method: "DELETE" }).catch(() => {}); saved.reload(); } }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">Chưa có. Soạn sản phẩm đầu tiên ở trên.</p>
        )}
        <p className="mt-3 flex items-start gap-1.5 text-xs text-ink-mute">
          <Info size={13} className="mt-0.5 shrink-0" aria-hidden /> File Excel gồm các cột phổ biến (SKU, tên, mô tả, giá, tồn kho, thuộc tính…). Mỗi sàn có mẫu đăng hàng loạt riêng trong trang quản lý người bán: tải mẫu của sàn rồi dán các cột tương ứng. Đăng trực tiếp qua API của sàn cần sàn duyệt đối tác – chưa bật.
        </p>
      </section>
      </Fold>
      {draft?.description && res?.mode === "ai" && (
        <details className="card p-5 text-sm">
          <summary className="cursor-pointer font-bold">Bản mô tả chung (xem trước)</summary>
          <div className="prose-chat mt-2">
            <ReactMarkdown>{draft.description}</ReactMarkdown>
          </div>
        </details>
      )}
    </div>
  );
}
