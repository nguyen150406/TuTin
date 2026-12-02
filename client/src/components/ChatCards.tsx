import { Link } from 'react-router-dom';
import { ExternalLink, Headset, PackageCheck } from 'lucide-react';
import { RiskBadge, Stars, VerifyBadge } from './ui';
import { CheckoutConfirm } from './CheckoutConfirm';
import { ReturnConfirmCard, ReturnStatusCard } from './ReturnWidgets';
import { BestOfferCard } from './BestOfferCard';
import { specLabel, specValue, vnd } from '../lib/format';

/** Renders structured, server-computed results attached to an assistant message. Numbers come from the backend, not the LLM. */
export function ChatCard({ card }: { card: any }) {
  switch (card.type) {
    case 'products':
      return (
        <div aria-label="Sản phẩm tìm thấy">{card.query && <p className="mb-1.5 text-xs text-ink-mute">Kết quả tìm cho “{card.query}”{card.relaxed ? ' (gần đúng — đã bỏ bớt từ khóa)' : ''}</p>}<div className="grid gap-2 sm:grid-cols-2">{card.items.map((p: any) => (
          <Link key={p.id} to={`/item/${p.bestListingId}`} className="flex gap-3 rounded-lg border border-line bg-white p-2.5 hover:border-brand">
            <img src={p.imageUrl} alt="" className="h-16 w-16 rounded object-cover" loading="lazy" />
            <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold leading-snug">{p.name}</p><div className="flex items-center gap-2"><b className="text-sm text-price">{vnd(p.priceVnd)}</b><Stars value={p.avgRating} count={p.reviewCount} /></div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-mute"><span className="truncate">{p.seller?.name}</span><VerifyBadge status={p.seller?.verificationStatus} /></div></div>
          </Link>))}</div></div>);
    case 'comparison':
      return (
        <div className="overflow-x-auto rounded-lg border border-line bg-white"><table className="w-full min-w-[480px] text-left text-sm"><caption className="sr-only">So sánh sản phẩm</caption>
          <thead className="bg-cream text-xs"><tr><th scope="col" className="p-2">Tiêu chí</th>{card.products.map((p: any) => <th key={p.id} scope="col" className="p-2 align-top"><Link className="hover:text-brand" to={`/products/${p.id}`}>{p.name}</Link></th>)}</tr></thead>
          <tbody><tr className="border-t border-line"><th scope="row" className="p-2 font-medium">Giá tốt nhất</th>{card.products.map((p: any) => <td key={p.id} className="p-2 font-bold text-price">{vnd(p.priceVnd)}</td>)}</tr>
            <tr className="border-t border-line"><th scope="row" className="p-2 font-medium">Đánh giá</th>{card.products.map((p: any) => <td key={p.id} className="p-2"><Stars value={p.avgRating} count={p.reviewCount} /></td>)}</tr>
            {card.specKeys.map((k: string) => <tr key={k} className="border-t border-line"><th scope="row" className="p-2 font-medium text-ink-soft">{specLabel(k)}</th>{card.products.map((p: any) => <td key={p.id} className="p-2">{p.specs?.[k] != null ? specValue(p.specs[k]) : '—'}</td>)}</tr>)}</tbody></table>
          <p className="border-t border-line p-2 text-xs text-ink-mute">Thông số mô phỏng, chưa xác minh.</p></div>);
    case 'risk_report':
      return (
        <div className="rounded-lg border border-line bg-white p-3"><div className="flex flex-wrap items-center justify-between gap-2"><RiskBadge band={card.band} score={card.score} /><Link className="flex items-center gap-1 text-sm font-semibold text-brand" to={`/reports/${card.reportId}`}>Xem báo cáo đầy đủ <ExternalLink size={13} aria-hidden /></Link></div>
          <p className="mt-1 text-sm font-medium">{card.targetLabel}</p>
          <ul className="mt-2 space-y-1 text-sm text-ink-soft">{card.topSignals?.map((s: any, i: number) => <li key={i}>• <b>{s.title}</b> {s.evidenceRefs?.length > 0 && <span className="text-xs text-ink-mute">({s.evidenceRefs.join(', ')})</span>}</li>)}{!card.topSignals?.length && <li>Không thấy tín hiệu đáng ngờ (không phải bảo đảm an toàn).</li>}</ul>
          <p className="mt-2 text-xs text-ink-mute">{card.scoreNote}</p></div>);
    case 'budget':
      return (
        <div className="space-y-2" aria-label="Phương án theo ngân sách"><p className="text-sm">Ngân sách: <b>{vnd(card.budgetVnd)}</b> <span className="text-xs text-ink-mute">(tổng tiền do máy chủ tính, gồm phí ship)</span></p>
          {[...(card.options || []), ...(card.overBudgetOption ? [card.overBudgetOption] : [])].map((o: any, i: number) => (
            <div key={i} className={`rounded-lg border bg-white p-3 ${o.overByVnd ? 'border-danger/40' : 'border-line'}`}><div className="flex flex-wrap justify-between gap-2"><b className="text-sm">{o.overByVnd ? 'Rẻ nhất nhưng VƯỢT ngân sách' : `Phương án ${i + 1}`}</b><span className={`text-sm font-bold ${o.overByVnd ? 'text-danger' : 'text-price'}`}>{vnd(o.totalVnd)}</span></div>
              <ul className="mt-1 text-sm">{o.items.map((it: any) => <li key={it.listingId} className="flex justify-between gap-2"><Link className="hover:text-brand" to={`/item/${it.listingId}`}>{it.name} <span className="text-xs text-ink-mute">· {it.sellerName}</span></Link><span>{vnd(it.priceVnd)}</span></li>)}</ul>
              <p className="mt-1 text-xs text-ink-mute">Ship {vnd(o.shippingTotalVnd)} · {o.overByVnd ? <span className="text-danger">vượt {vnd(o.overByVnd)}</span> : <>còn lại {vnd(o.remainingBudgetVnd)}</>}</p></div>))}
          {!card.options?.length && !card.overBudgetOption && <p className="text-sm text-ink-soft">Không tìm được phương án phù hợp{card.unmetNeeds?.length ? ` cho: ${card.unmetNeeds.join(', ')}` : ''}.</p>}</div>);
    case 'cart':
      return (
        <div className="rounded-lg border border-line bg-white p-3 text-sm">{card.justAdded && <p className="mb-1 font-semibold text-brand">Đã thêm {card.justAdded} vào giỏ — chưa đặt đơn.</p>}
          {card.items?.length ? <><ul>{card.items.map((l: any) => <li key={l.listingId} className="flex justify-between gap-2 py-0.5"><span>{l.name} × {l.quantity}</span><b>{vnd(l.lineTotalVnd)}</b></li>)}</ul><p className="mt-1 border-t border-line pt-1 font-semibold">Tổng {vnd(card.totalVnd)} <Link to="/cart" className="ml-2 text-brand underline">Mở giỏ hàng</Link></p></> : 'Giỏ hàng trống.'}</div>);
    case 'checkout_confirm':
      return <div className="rounded-lg border-2 border-brand/40 bg-white p-3"><CheckoutConfirm compact items={card.items} subtotalVnd={card.subtotalVnd} shippingTotalVnd={card.shippingTotalVnd} totalVnd={card.totalVnd} confirmToken={card.confirmToken} /><p className="mt-2 text-xs text-ink-mute">Mã xác nhận hết hạn sau {card.expiresInMinutes} phút. Trợ lý không thể tự bấm nút này.</p></div>;
    case 'payment_prompt':
      return <div className="rounded-lg border border-line bg-white p-3 text-sm">Đơn <b>{card.orderCode}</b> · {vnd(card.totalVnd)} <Link className="btn-primary ml-2 !py-1.5" to={`/orders/${card.orderId}`}>Đến trang thanh toán mô phỏng</Link></div>;
    case 'best_offer':
      return <BestOfferCard card={card} />;
    case 'return_confirm':
      return <ReturnConfirmCard card={{ ...card, via: 'AI_ASSISTANT' }} />;
    case 'return_status':
      return <ReturnStatusCard card={card} />;
    case 'product_info':
      return (
        <Link to={card.listingId ? `/item/${card.listingId}` : `/products/${card.productId}`} className="flex items-center gap-3 rounded-lg border border-line bg-white p-2.5 hover:border-brand">
          <img src={card.imageUrl} alt="" className="h-14 w-14 rounded object-cover" />
          <div className="min-w-0 flex-1 text-sm"><p className="line-clamp-1 font-semibold">{card.name}</p>
            <p className="flex flex-wrap items-center gap-x-3 text-xs text-ink-mute">{card.priceVnd != null && <b className="text-price">{vnd(card.priceVnd)}</b>}{card.stock != null && <span className="flex items-center gap-1"><PackageCheck size={12} aria-hidden />{card.stock > 0 ? `Còn ${card.stock}` : 'Tạm hết hàng'}</span>}{card.sellerName && <span>{card.sellerName}</span>}<span>Bảo hành {card.warrantyMonths || 0} tháng</span></p></div>
          <span className="text-xs text-ink-mute">Dữ liệu đã tra</span>
        </Link>);
    case 'handoff':
      return (
        <div className="flex items-start gap-3 rounded-lg border border-info/30 bg-info-soft p-3 text-sm text-info" role="status">
          <Headset size={18} className="mt-0.5 shrink-0" aria-hidden />
          <div><b>Đã chuyển câu hỏi cho shop · mã {card.ticketCode}</b><p className="mt-0.5 text-xs">“{card.question}”{card.productName ? ` — ${card.productName}` : ''}. Shop sẽ trả lời trong ứng dụng (thường trong 24 giờ).</p></div>
        </div>);
    default:
      return null;
  }
}
