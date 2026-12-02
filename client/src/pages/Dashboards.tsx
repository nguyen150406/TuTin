import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useAsync } from '../lib/useAsync';
import { dateTimeVi, vnd } from '../lib/format';
import { DemoBadge, ErrorBox, PageTitle, Spinner, VerifyBadge } from '../components/ui';
import { useSearchParams } from 'react-router-dom';
import { TrustSafety } from './TrustSafety';

export function SellerDashboard() {
  const d = useAsync(() => api('/seller/dashboard'), []);
  const [f, setF] = useState({ sku: '', priceVnd: '', stockQuantity: '', shippingFeeVnd: '15000' }); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (d.loading) return <Spinner />;
  if (d.error) return <ErrorBox error={d.error} onRetry={d.reload} />;
  const { seller, stats, listings } = d.data;
  const create = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await api('/seller/listings', { method: 'POST', body: { sku: f.sku.trim(), priceVnd: Number(f.priceVnd), stockQuantity: Number(f.stockQuantity), shippingFeeVnd: Number(f.shippingFeeVnd) } }); setMsg({ ok: true, t: 'Đã tạo niêm yết.' }); setF({ ...f, sku: '', priceVnd: '', stockQuantity: '' }); d.reload(); } catch (e: any) { setMsg({ ok: false, t: e.message }); }
  };
  const patch = async (id: string, body: object) => { try { await api(`/seller/listings/${id}`, { method: 'PATCH', body }); d.reload(); } catch (e: any) { setMsg({ ok: false, t: e.message }); } };
  return (
    <div className="space-y-6"><PageTitle sub={<span className="flex items-center gap-2">{seller.code} <VerifyBadge status={seller.verificationStatus} /></span>}>{seller.displayName}</PageTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{[['Đang bán', stats.activeListings], ['Tổng niêm yết', stats.totalListings], ['Sắp hết hàng', stats.lowStock], ['Hết hàng', stats.outOfStock], ['Đơn thật', stats.realOrders]].map(([l, v]) => <div key={l as string} className="card p-4"><p className="text-xs text-ink-mute">{l}</p><p className="font-display text-2xl font-bold">{v}</p></div>)}</div>
      <form onSubmit={create} className="card grid gap-3 p-5 md:grid-cols-5"><h2 className="font-semibold md:col-span-5">Thêm niêm yết cho sản phẩm trong danh mục</h2>
        <div className="md:col-span-2"><label className="label" htmlFor="sku">SKU sản phẩm</label><input id="sku" className="input" required value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} placeholder="TM-TAING-0044" /></div>
        <div><label className="label" htmlFor="pr">Giá (đ)</label><input id="pr" className="input" required inputMode="numeric" value={f.priceVnd} onChange={(e) => setF({ ...f, priceVnd: e.target.value.replace(/\D/g, '') })} /></div>
        <div><label className="label" htmlFor="st">Tồn kho</label><input id="st" className="input" required inputMode="numeric" value={f.stockQuantity} onChange={(e) => setF({ ...f, stockQuantity: e.target.value.replace(/\D/g, '') })} /></div>
        <div className="flex items-end"><button className="btn-primary w-full">Tạo niêm yết</button></div>
        {msg && <p className={`text-sm md:col-span-5 ${msg.ok ? 'text-trust' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}</form>
      <div className="card overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><caption className="sr-only">Niêm yết của bạn</caption><thead className="bg-cream text-xs"><tr><th scope="col" className="p-3">Sản phẩm</th><th scope="col" className="p-3">Giá</th><th scope="col" className="p-3">Tồn kho</th><th scope="col" className="p-3">Trạng thái</th><th scope="col" className="p-3" /></tr></thead>
        <tbody>{listings.map((l: any) => <tr key={l.id} className="border-t border-line"><td className="p-3"><b>{l.product.name}</b><br /><span className="text-xs text-ink-mute">{l.code}</span></td><td className="p-3">{vnd(l.priceVnd)}</td>
          <td className="p-3"><input className="input !w-24 !py-1.5" aria-label={`Tồn kho ${l.code}`} inputMode="numeric" defaultValue={l.stockQuantity} onBlur={(e) => { const n = Number(e.target.value); if (n !== l.stockQuantity && n >= 0) patch(l.id, { stockQuantity: n }); }} /></td>
          <td className="p-3">{l.status === 'ACTIVE' ? 'Đang bán' : 'Tạm dừng'}</td><td className="p-3 text-right"><button className="btn-ghost !py-1.5" onClick={() => patch(l.id, { status: l.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })}>{l.status === 'ACTIVE' ? 'Tạm dừng' : 'Bán lại'}</button></td></tr>)}
          {!listings.length && <tr><td colSpan={5} className="p-6 text-center text-ink-soft">Chưa có niêm yết.</td></tr>}</tbody></table></div>
    </div>
  );
}

export function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'data' ? 'data' : 'trust';
  const btn = (t: string) => `rounded-lg px-4 py-2 text-sm font-semibold ${tab === t ? 'bg-brand text-white' : 'text-ink-soft hover:bg-cream'}`;
  return (
    <div className="space-y-6"><PageTitle sub="An toàn sàn (agent tự kiểm tra gian lận), dữ liệu, nguồn gốc dữ liệu và nhật ký AI.">Quản trị</PageTitle>
      <div className="flex gap-2" role="tablist"><button role="tab" aria-selected={tab === 'trust'} className={btn('trust')} onClick={() => setParams({})}>An toàn sàn</button><button role="tab" aria-selected={tab === 'data'} className={btn('data')} onClick={() => setParams({ tab: 'data' })}>Dữ liệu &amp; AI</button></div>
      {tab === 'trust' ? <TrustSafety /> : <AdminData />}
    </div>
  );
}

function AdminData() {
  const stats = useAsync(() => api('/admin/stats'), []);
  const src = useAsync(() => api('/admin/sources'), []);
  const fb = useAsync(() => api('/admin/feedback'), []);
  const runs = useAsync(() => api('/admin/ai-runs'), []);
  const [kind, setKind] = useState<'products' | 'listings'>('products'); const [format, setFormat] = useState<'csv' | 'json'>('csv'); const [content, setContent] = useState(''); const [res, setRes] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const onFile = async (file?: File) => { if (!file) return; setContent(await file.text()); setFormat(file.name.endsWith('.json') ? 'json' : 'csv'); };
  const doImport = async () => { setBusy(true); setErr(null); setRes(null); try { setRes(await api('/admin/import', { method: 'POST', body: { kind, format, content } })); stats.reload(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  if (stats.loading) return <Spinner />;
  if (stats.error) return <ErrorBox error={stats.error} onRetry={stats.reload} />;
  const c = stats.data.counts;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">{Object.entries({ 'Sản phẩm': c.products, 'Người bán': c.sellers, 'Niêm yết': c.listings, 'Đánh giá': c.reviews, 'Đơn hàng': c.orders, 'Người dùng': c.users, 'Mô phỏng': c.syntheticProducts, 'Lượt AI': c.aiRuns }).map(([l, v]) => <div key={l} className="card p-3"><p className="text-xs text-ink-mute">{l}</p><p className="font-display text-xl font-bold">{(v as number).toLocaleString('vi-VN')}</p></div>)}</div>

      <section className="card space-y-3 p-5" aria-labelledby="imp"><h2 id="imp" className="font-semibold">Nhập dữ liệu CSV/JSON</h2>
        <p className="text-sm text-ink-soft">Chỉ nhập dữ liệu bạn có quyền sử dụng. Bản ghi nhập vào <b>không</b> được gắn nhãn mô phỏng trừ khi cột <code>is_synthetic</code> = true. Không thu thập dữ liệu trái phép từ các sàn.</p>
        <div className="grid gap-3 sm:grid-cols-3"><div><label className="label" htmlFor="k">Loại</label><select id="k" className="input" value={kind} onChange={(e) => setKind(e.target.value as any)}><option value="products">Sản phẩm (products.csv)</option><option value="listings">Niêm yết (listings)</option></select></div>
          <div><label className="label" htmlFor="fm">Định dạng</label><select id="fm" className="input" value={format} onChange={(e) => setFormat(e.target.value as any)}><option value="csv">CSV</option><option value="json">JSON</option></select></div>
          <div><label className="label" htmlFor="fl">Tệp</label><input id="fl" type="file" accept=".csv,.json" className="input" onChange={(e) => onFile(e.target.files?.[0])} /></div></div>
        <textarea className="input h-32 font-mono text-xs" aria-label="Nội dung nhập" value={content} onChange={(e) => setContent(e.target.value)} placeholder={kind === 'products' ? 'sku,name,brand,model,category_slug,description,specifications_json,warranty_months,official_product_url,data_source,source_license' : 'sku,seller_code,price_vnd,stock_quantity,shipping_fee_vnd'} />
        <button className="btn-primary" disabled={busy || content.length < 2} onClick={doImport}>{busy ? 'Đang nhập…' : 'Nhập dữ liệu'}</button>
        {err && <p className="text-sm text-danger" role="alert">{err}</p>}
        {res && <div className="rounded-lg bg-cream p-3 text-sm" role="status">Tổng {res.total} dòng: tạo mới <b>{res.created}</b>, cập nhật <b>{res.updated}</b>, lỗi <b>{res.errors.length}</b>.{res.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-danger">{res.errors.map((e: any) => <li key={e.row}>Dòng {e.row}: {e.message}</li>)}</ul>}</div>}</section>

      <section className="card overflow-x-auto" aria-labelledby="prov"><h2 id="prov" className="p-5 pb-2 font-semibold">Nguồn gốc dữ liệu (provenance) <DemoBadge /></h2>
        {src.data && <table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-cream text-xs"><tr><th scope="col" className="p-3">Nguồn</th><th scope="col" className="p-3">Loại</th><th scope="col" className="p-3">Giấy phép / quyền</th><th scope="col" className="p-3">SHA-256</th></tr></thead>
          <tbody>{src.data.items.map((s: any) => <tr key={s.sourceId} className="border-t border-line"><td className="p-3">{s.sourceName}</td><td className="p-3">{s.dataType}</td><td className="p-3 text-xs text-ink-soft">{s.licenseOrPermission}</td><td className="p-3 font-mono text-xs">{s.contentHash?.slice(0, 12)}…</td></tr>)}</tbody></table>}</section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5"><h2 className="mb-2 font-semibold">Phản hồi “kết quả rủi ro sai”</h2>{fb.data?.items.length ? <ul className="space-y-2 text-sm">{fb.data.items.map((f: any) => <li key={f._id} className="rounded-lg border border-line p-2"><b>{f.reportId?.targetLabel}</b> ({f.reportId?.band})<p className="text-ink-soft">{f.comment}</p><p className="text-xs text-ink-mute">{dateTimeVi(f.createdAt)}</p></li>)}</ul> : <p className="text-sm text-ink-soft">Chưa có phản hồi.</p>}</div>
        <div className="card p-5"><h2 className="mb-2 font-semibold">Lượt gọi AI gần đây</h2>{runs.data?.items.length ? <ul className="max-h-80 space-y-1 overflow-y-auto text-xs">{runs.data.items.slice(0, 30).map((r: any) => <li key={r._id} className="flex justify-between gap-2 border-b border-line py-1"><span>{r.agentName} · {r.model}</span><span className={r.status === 'OK' ? 'text-trust' : 'text-danger'}>{r.status}{r.errorCode ? ` ${r.errorCode}` : ''} · {r.latencyMs}ms · {r.inputTokens ?? '?'}/{r.outputTokens ?? '?'} tok · {r.toolCallsCount} tool</span></li>)}</ul> : <p className="text-sm text-ink-soft">Chưa có lượt gọi AI.</p>}</div>
      </section>
    </div>
  );
}
