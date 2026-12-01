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
  nen_mua: { bg: "#e8f3ec", fg: "#13663b", border: "#a8d4ba" },
  can_nhac: { bg: "#fdf2de", fg: "#8a4900", border: "#ebc687" },
  dung_mua: { bg: "#b42318", fg: "#ffffff", border: "#b42318" },
  chua_du_du_lieu: { bg: "#eef1f5", fg: "#42526a", border: "#c6cfd9" },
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
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#faf6ee", fontFamily: "BVP", fontSize: 64, fontWeight: 700, color: "#162a45" }}>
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
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#faf6ee", padding: "56px 64px", fontFamily: "BVP", color: "#171513" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #171513", paddingBottom: 20 }}>
          <div style={{ fontSize: 40, fontWeight: 700, color: "#162a45" }}>TuTin</div>
          <div style={{ fontSize: 26, fontWeight: 500, color: "#433e37" }}>Kiểm chứng độc lập trước khi mua</div>
        </div>
        <div style={{ marginTop: 32, fontSize: 40, fontWeight: 600, lineHeight: 1.3, color: "#171513", display: "flex" }}>{clip(r.product.name, 90)}</div>
        <div style={{ marginTop: 28, display: "flex", flexDirection: "column", background: t.bg, border: `3px solid ${t.border}`, borderRadius: 12, padding: "28px 36px", color: r.verdict === "dung_mua" ? "#ffffff" : "#171513" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 58, fontWeight: 700, color: t.fg }}>
            <Mark verdict={r.verdict} color={t.fg} />
            {VERDICT_LABEL[r.verdict].toUpperCase()}
          </div>
          <div style={{ marginTop: 16, fontSize: 34, fontWeight: 500, lineHeight: 1.35, display: "flex" }}>{clip(r.headline, 90)}</div>
        </div>
        {reason && <div style={{ marginTop: 26, fontSize: 30, fontWeight: 500, color: "#433e37", lineHeight: 1.4, display: "flex" }}>{clip(reason, 110)}</div>}
      </div>
    ),
    { ...size, fonts },
  );
}
