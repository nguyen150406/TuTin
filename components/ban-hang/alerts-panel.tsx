"use client";

import { AlertOctagon, AlertTriangle, BellRing, Bot, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { useApi } from "./api";
import { ChannelChip, ErrorBox, TONE, vndShort } from "./ui";

// Cảnh báo chủ động ở "Việc hôm nay": quy tắc trong code tìm vấn đề và tính số tiền ảnh hưởng; mỗi cảnh báo có việc nên làm
// và nút giao luôn cho trợ lý AI xử lý (agent tự làm bằng công cụ, có hoàn tác) hoặc hỏi vì sao.

type Level = "khan" | "chu_y" | "goi_y";
export type AlertItem = { id: string; level: Level; kind: string; title: string; detail: string; action: string; channel?: string; sku?: string; impact_vnd?: number };
type AlertsRes = { days: number; counts: Record<Level, number>; alerts: AlertItem[]; total: number };

// accent = vạch màu bên trái thẻ, text = màu số tiền ảnh hưởng.
const LEVEL: Record<Level, { label: string; tone: string; accent: string; text: string; Icon: typeof AlertTriangle }> = {
  khan: { label: "Cần xử lý ngay", tone: "crit", accent: "!border-l-crit", text: "text-crit", Icon: AlertOctagon },
  chu_y: { label: "Cần chú ý", tone: "warn", accent: "!border-l-warn", text: "text-warn", Icon: AlertTriangle },
  goi_y: { label: "Gợi ý", tone: "info", accent: "!border-l-info", text: "text-info", Icon: Lightbulb },
};
const CH_NAME: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok Shop", lazada: "Lazada", tiki: "Tiki", momo: "QR MoMo", khac: "Kênh khác" };

export function AlertsPanel({ ask }: { ask: (q: string) => void }) {
  const q = useApi<AlertsRes>("/canh-bao");
  const [all, setAll] = useState(false);
  if (q.error) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!q.data) return null;
  const { alerts, counts } = q.data;
  if (!alerts.length)
    return (
      <section className="card flex items-center gap-3 p-4 text-sm">
        <span className={`grid h-9 w-9 place-items-center rounded-xl border ${TONE.trust}`}>
          <BellRing size={17} aria-hidden />
        </span>
        Chưa thấy vấn đề nào cần xử lý trong 30 ngày qua.
      </section>
    );
  const shown = all ? alerts : alerts.slice(0, 4);
  return (
    <section className="card p-5" aria-labelledby="alerts-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="alerts-title" className="flex items-center gap-2 text-lg font-bold">
          <BellRing size={18} aria-hidden /> Việc cần làm hôm nay
        </h2>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(["khan", "chu_y", "goi_y"] as const).map((l) =>
            counts[l] ? (
              <span key={l} className={`chip border ${TONE[LEVEL[l].tone]}`}>
                {counts[l]} {LEVEL[l].label.toLowerCase()}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <ul className="grid gap-3 @2xl:grid-cols-2">
        {shown.map((a) => {
          const L = LEVEL[a.level];
          return (
            <li key={a.id} className={`flex flex-col gap-2.5 rounded-2xl border border-l-4 border-line bg-white p-4 ${L.accent}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`chip border !py-0.5 text-[11px] font-bold ${TONE[L.tone]}`}>
                  <L.Icon size={12} aria-hidden /> {L.label}
                </span>
                {a.impact_vnd ? (
                  <span className="text-xs text-ink-mute">
                    ảnh hưởng <b className={`tabular-nums ${L.text}`}>~{vndShort(a.impact_vnd)}</b>/tháng
                  </span>
                ) : null}
              </div>
              <p className="text-[15px] font-bold leading-snug text-ink">{a.title}</p>
              <p className="text-[13px] leading-relaxed text-ink-soft">{a.detail}</p>
              <p className="rounded-xl bg-cream px-3 py-2 text-[13px] leading-relaxed text-ink">
                <b>Nên làm:</b> {a.action}
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                {a.channel ? <ChannelChip channel={a.channel} name={CH_NAME[a.channel] ?? a.channel} /> : <span />}
                <span className="flex flex-wrap gap-1.5">
                  <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={() => ask(`Giải thích giúp tôi cảnh báo "${a.title}": vì sao xảy ra và ảnh hưởng bao nhiêu?`)}>
                    <MessageCircleQuestion size={14} aria-hidden /> Vì sao?
                  </button>
                  <button type="button" className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => ask(`Xử lý giúp tôi việc này: "${a.title}". Gợi ý: ${a.action} Làm luôn phần bạn làm được bằng công cụ rồi báo lại; việc cần tôi quyết thì hỏi lại.`)}>
                    <Bot size={14} aria-hidden /> Giao trợ lý xử lý
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {alerts.length > 4 && (
        <button type="button" className="btn-ghost mt-3 text-sm" onClick={() => setAll(!all)}>
          {all ? "Thu gọn" : `Xem thêm ${alerts.length - 4} cảnh báo`}
        </button>
      )}
    </section>
  );
}
