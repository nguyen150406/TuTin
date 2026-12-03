"use client";

import { AlertOctagon, AlertTriangle, BellRing, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { useApi } from "./api";
import { ChannelChip, ErrorBox, TONE, vndShort } from "./ui";

// Cảnh báo chủ động trên Tổng quan: quy tắc trong code tìm vấn đề và tính số tiền ảnh hưởng; mỗi cảnh báo có việc nên làm.

type Level = "khan" | "chu_y" | "goi_y";
export type AlertItem = { id: string; level: Level; kind: string; title: string; detail: string; action: string; channel?: string; sku?: string; impact_vnd?: number };
type AlertsRes = { days: number; counts: Record<Level, number>; alerts: AlertItem[]; total: number };

const LEVEL: Record<Level, { label: string; tone: string; Icon: typeof AlertTriangle }> = {
  khan: { label: "Cần xử lý ngay", tone: "crit", Icon: AlertOctagon },
  chu_y: { label: "Cần chú ý", tone: "warn", Icon: AlertTriangle },
  goi_y: { label: "Gợi ý", tone: "info", Icon: Lightbulb },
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
      <section className="card flex items-center gap-3 p-4 text-base">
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
        <div className="flex flex-wrap gap-1.5 text-sm">
          {(["khan", "chu_y", "goi_y"] as const).map((l) =>
            counts[l] ? (
              <span key={l} className={`chip border ${TONE[LEVEL[l].tone]}`}>
                {counts[l]} {LEVEL[l].label.toLowerCase()}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((a) => {
          const L = LEVEL[a.level];
          return (
            <li key={a.id} className={`flex flex-col gap-2 rounded-2xl border p-4 ${TONE[L.tone]}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-start gap-2 font-bold text-ink">
                  <L.Icon size={17} className="mt-0.5 shrink-0" aria-hidden />
                  <span>{a.title}</span>
                </p>
                {a.impact_vnd ? <span className="shrink-0 text-sm font-bold tabular-nums">~{vndShort(a.impact_vnd)}/tháng</span> : null}
              </div>
              <p className="text-base text-ink-soft">{a.detail}</p>
              <p className="text-base text-ink">
                <b>Nên làm:</b> {a.action}
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                {a.channel ? <ChannelChip channel={a.channel} name={CH_NAME[a.channel] ?? a.channel} /> : <span />}
                <button type="button" className="btn-ghost !px-2.5 !py-1.5 text-sm" onClick={() => ask(`Giải thích giúp tôi cảnh báo "${a.title}" và nên làm gì cụ thể?`)}>
                  <MessageCircleQuestion size={14} aria-hidden /> Hỏi trợ lý
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {alerts.length > 4 && (
        <button type="button" className="btn-ghost mt-3 text-base" onClick={() => setAll(!all)}>
          {all ? "Thu gọn" : `Xem thêm ${alerts.length - 4} cảnh báo`}
        </button>
      )}
    </section>
  );
}
