import { Link } from 'react-router-dom';
import { vnd } from '../lib/format';
import { BarSeries, Delta, RatingBars, Spark, StockBadge, dec, dm, vndShort } from './SellerCharts';

/** Structured, server-computed results attached to a Seller AI answer. Numbers come from the backend, not the LLM. */
export function SellerChatCard({ card, onOpenProduct }: { card: any; onOpenProduct?: (id: string) => void }) {
  switch (card.type) {
    case 'seller_inventory': {
      const s = card.summary;
      return (
        <div className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-line bg-cream px-3 py-2 text-xs text-ink-soft">
            <span>Dự báo <b className="text-ink">{card.horizonDays} ngày</b></span><span>Hết hàng <b className="text-ink">{s.outOfStock}</b></span><span>Sắp hết <b className="text-ink">{s.critical}</b></span><span>Cần nhập <b className="text-ink">{s.low}</b></span>
            {card.scope !== 'overstock' && <><span>Tổng nên nhập <b className="text-ink">{s.totalRecommendedUnits}</b></span><span>Vốn ước tính <b className="text-ink">{vnd(s.totalRestockCostVnd)}</b></span></>}
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs">
            <caption className="sr-only">Dự báo tồn kho và số lượng nên nhập</caption>
            <thead className="text-ink-mute"><tr><th scope="col" className="p-2">Sản phẩm</th><th scope="col" className="p-2">Trạng thái</th><th scope="col" className="p-2 text-right">Tồn</th><th scope="col" className="p-2">14 ngày qua</th><th scope="col" className="p-2 text-right">Bán/ngày</th><th scope="col" className="p-2 text-right">Còn ~ngày</th><th scope="col" className="p-2 text-right">Nên nhập</th></tr></thead>
            <tbody>{card.items.map((x: any) => (
              <tr key={x.id} className="border-t border-line align-middle">
                <td className="p-2"><button type="button" className="flex items-center gap-2 text-left hover:text-brand" onClick={() => onOpenProduct?.(x.id)}><img src={x.imageUrl} alt="" className="h-8 w-8 rounded object-cover" /><span><span className="line-clamp-1 font-semibold">{x.name}</span><span className="text-ink-mute">{x.code} · về hàng {x.leadTimeDays} ngày</span></span></button></td>
                <td className="p-2"><StockBadge status={x.status} title={x.statusLabel} /></td>
                <td className="p-2 text-right tabular-nums">{x.stockQuantity}</td>
                <td className="p-2"><Spark values={x.last14Days || []} /></td>
                <td className="p-2 text-right tabular-nums">{dec(x.forecastDailyRate)}{x.trendPct != null && <span className={`ml-1 ${x.trendPct >= 0 ? 'text-[#047857]' : 'text-danger'}`}>{x.trendPct >= 0 ? '▲' : '▼'}{Math.abs(x.trendPct)}%</span>}</td>
                <td className="p-2 text-right tabular-nums">{x.stockQuantity === 0 ? 'đã hết' : dec(x.daysOfCover)}{x.stockoutDate && x.stockQuantity > 0 && <span className="block text-ink-mute">hết ~{dm(x.stockoutDate)}</span>}</td>
                <td className="p-2 text-right"><b className="tabular-nums text-brand">{x.recommendedQty}</b>{x.recommendedQty !== x.reorderQty && <span className="block text-ink-mute">nhu cầu {x.reorderQty}</span>}{x.restockCostVnd ? <span className="block text-ink-mute">{vndShort(x.restockCostVnd)}</span> : null}</td>
              </tr>))}
              {!card.items.length && <tr><td colSpan={7} className="p-4 text-center text-ink-soft">Không có sản phẩm nào trong nhóm này.</td></tr>}</tbody></table></div>
          <details className="border-t border-line px-3 py-2 text-xs text-ink-mute"><summary className="cursor-pointer font-semibold text-ink-soft">Cách tính</summary><p className="mt-1">{card.method}</p></details>
        </div>
      );
    }
    case 'seller_sales':
      return (
        <div className="rounded-xl border border-line bg-white p-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Doanh thu', vnd(card.current.revenueVnd), card.change.revenuePct], ['Đơn hàng', card.current.orders, card.change.ordersPct], ['Sản phẩm bán', card.current.units, card.change.unitsPct], ['Giá trị đơn TB', vnd(card.current.avgOrderValueVnd), null]].map(([l, v, p]) => (
              <div key={l as string}><p className="text-xs text-ink-mute">{l} {card.periodDays} ngày</p><p className="font-bold tabular-nums">{v as any}</p>{p !== null && <Delta pct={p as number} suffix="" />}</div>))}
          </div>
          <div className="mt-3"><BarSeries data={card.series} value={(d) => d.revenueVnd} label="Doanh thu theo ngày" format={vndShort} height={150} /></div>
        </div>
      );
    case 'seller_products':
      return (
        <div className="overflow-x-auto rounded-xl border border-line bg-white"><table className="w-full min-w-[520px] text-left text-xs"><caption className="sr-only">Xếp hạng sản phẩm</caption>
          <thead className="text-ink-mute"><tr><th scope="col" className="p-2">#</th><th scope="col" className="p-2">Sản phẩm</th><th scope="col" className="p-2 text-right">Đã bán {card.days}n</th><th scope="col" className="p-2 text-right">Tăng trưởng</th><th scope="col" className="p-2 text-right">Doanh thu</th><th scope="col" className="p-2 text-right">Đánh giá</th></tr></thead>
          <tbody>{card.items.map((x: any, i: number) => <tr key={x.id} className="border-t border-line"><td className="p-2 text-ink-mute">{i + 1}</td><td className="p-2"><button type="button" className="line-clamp-1 text-left font-semibold hover:text-brand" onClick={() => onOpenProduct?.(x.id)}>{x.name}</button><span className="text-ink-mute">{x.code}</span></td><td className="p-2 text-right tabular-nums">{x.units}</td><td className="p-2 text-right"><Delta pct={x.growthPct} suffix="" /></td><td className="p-2 text-right tabular-nums">{vnd(x.revenueVnd)}</td><td className="p-2 text-right">{x.rating}★ <span className="text-ink-mute">({x.reviewCount})</span></td></tr>)}</tbody></table></div>
      );
    case 'seller_reviews':
      return (
        <div className="grid gap-3 rounded-xl border border-line bg-white p-3 sm:grid-cols-[220px_1fr]">
          <div><p className="text-xs text-ink-mute">{typeof card.scope === 'string' ? card.scope : `${card.scope.name} (${card.scope.code})`}</p><p className="text-2xl font-bold">{card.avg}★ <span className="text-sm font-normal text-ink-mute">/ {card.total} đánh giá</span></p><div className="mt-2"><RatingBars dist={card.distribution} /></div></div>
          <div className="space-y-2 text-xs">
            {card.negativeThemes?.length > 0 && <div><p className="font-semibold text-danger">Khách chê</p><div className="mt-1 flex flex-wrap gap-1">{card.negativeThemes.slice(0, 5).map((t: any) => <span key={t.theme} className="chip bg-danger-soft text-danger">{t.theme} · {t.count}</span>)}</div></div>}
            {card.positiveThemes?.length > 0 && <div><p className="font-semibold text-[#047857]">Khách khen</p><div className="mt-1 flex flex-wrap gap-1">{card.positiveThemes.slice(0, 5).map((t: any) => <span key={t.theme} className="chip bg-[#e7f8f1] text-[#047857]">{t.theme} · {t.count}</span>)}</div></div>}
            {card.unansweredNegative > 0 && <p className="text-ink-soft">{card.unansweredNegative} đánh giá 1–2★ chưa phản hồi — <Link className="font-semibold text-brand underline" to="/seller?tab=reviews">mở tab Đánh giá</Link></p>}
          </div>
        </div>
      );
    case 'seller_orders': {
      const b = card.byStatus || {};
      return (
        <div className="rounded-xl border border-line bg-white p-3 text-xs">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{[['Chờ giao', b.PAID], ['Chờ thanh toán', b.PENDING_PAYMENT], ['Hoàn tất', b.COMPLETED], ['Đã hủy', b.CANCELLED], ['Hoàn tiền', b.REFUNDED], ['Tổng', card.totalOrders]].map(([l, v]) => <div key={l as string} className="rounded-lg bg-cream p-2"><p className="text-ink-mute">{l}</p><p className="text-base font-bold tabular-nums">{(v as number) || 0}</p></div>)}</div>
          <Link className="mt-2 inline-block font-semibold text-brand underline" to="/seller?tab=orders">Mở danh sách đơn hàng</Link>
        </div>
      );
    }
    default:
      return null;
  }
}
