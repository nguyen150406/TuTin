import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadShared } from "@/lib/check/shared";
import type { Verdict } from "@/lib/schema/check";
import { VERDICT_LABEL } from "@/lib/ui/check-state";

// Ảnh xem trước khi gửi link /r/[id] qua Zalo / Messenger (SAA-36, docs/03 mục 3.6): tên món + kết luận + 1 lý do.
// Font Be Vietnam Pro đóng gói trong assets/fonts (OFL) – font mặc định của next/og không có dấu tiếng Việt.

export const alt = "Kết quả TuTin kiểm tra sản phẩm";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontDir = join(process.cwd(), "assets/fonts");
const [bold, medium] = await Promise.all([readFile(join(fontDir, "BeVietnamPro-Bold.ttf")), readFile(join(fontDir, "BeVietnamPro-Medium.ttf"))]);

// Cùng tông với thẻ kết quả (components/result-card.tsx).
const TONE: Record<Verdict, { bg: string; fg: string; border: string }> = {
  nen_mua: { bg: "#e2f5ec", fg: "#0e7a55", border: "#a6dcc4" },
  can_nhac: { bg: "#fdf1dc", fg: "#9a5a00", border: "#f0cd8e" },
  dung_mua: { bg: "#cf2f33", fg: "#ffffff", border: "#cf2f33" },
  chua_du_du_lieu: { bg: "#ecf0f5", fg: "#4f6283", border: "#c9d3e0" },
};

/** Biểu tượng vẽ bằng SVG (font không có ký tự ✓ ✕): màu đi kèm chữ, không chỉ dựa vào màu. */
function Mark({ verdict, color }: { verdict: Verdict; color: string }) {
  const stroke = { stroke: color, strokeWidth: 9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <svg width="72" height="72" viewBox="0 0 72 72" style={{ marginRight: 24 }}>
      <circle cx="36" cy="36" r="32" fill="none" stroke={color} strokeWidth="6" />
      {verdict === "nen_mua" && <polyline points="22,37 32,47 51,26" {...stroke} />}
      {verdict === "dung_mua" && <path d="M25 25 L47 47 M47 25 L25 47" {...stroke} />}
      {verdict === "can_nhac" && <path d="M36 20 L36 40 M36 52 L36 53" {...stroke} />}
      {verdict === "chua_du_du_lieu" && <path d="M27 28 Q27 19 36 19 Q45 19 45 28 Q45 34 36 37 L36 41 M36 52 L36 53" {...stroke} />}
    </svg>
  );
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shared = await loadShared(id);
  const fonts = [
    { name: "BVP", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "BVP", data: medium, weight: 500 as const, style: "normal" as const },
  ];
  if (!shared) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f6fb", fontFamily: "BVP", fontSize: 64, fontWeight: 700, color: "#1c4d8d" }}>
          TuTin – Kiểm chứng trước khi mua
        </div>
      ),
      { ...size, fonts },
    );
  }
  const r = shared.result;
  const t = TONE[r.verdict];
  const reason = r.reasons[0]?.text ?? r.scam_signals[0]?.evidence;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f1f6fb", padding: "56px 64px", fontFamily: "BVP", color: "#0f2854" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #0f2854", paddingBottom: 20 }}>
          <div style={{ fontSize: 40, fontWeight: 700, color: "#1c4d8d" }}>TuTin</div>
          <div style={{ fontSize: 26, fontWeight: 500, color: "#2b3f61" }}>Kiểm chứng độc lập trước khi mua</div>
        </div>
        <div style={{ marginTop: 32, fontSize: 40, fontWeight: 600, lineHeight: 1.3, color: "#0f2854", display: "flex" }}>{clip(r.product.name, 90)}</div>
        <div style={{ marginTop: 28, display: "flex", flexDirection: "column", background: t.bg, border: `3px solid ${t.border}`, borderRadius: 12, padding: "28px 36px", color: r.verdict === "dung_mua" ? "#ffffff" : "#0f2854" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 58, fontWeight: 700, color: t.fg }}>
            <Mark verdict={r.verdict} color={t.fg} />
            {VERDICT_LABEL[r.verdict].toUpperCase()}
          </div>
          <div style={{ marginTop: 16, fontSize: 34, fontWeight: 500, lineHeight: 1.35, display: "flex" }}>{clip(r.headline, 90)}</div>
        </div>
        {reason && <div style={{ marginTop: 26, fontSize: 30, fontWeight: 500, color: "#2b3f61", lineHeight: 1.4, display: "flex" }}>{clip(reason, 110)}</div>}
      </div>
    ),
    { ...size, fonts },
  );
}
