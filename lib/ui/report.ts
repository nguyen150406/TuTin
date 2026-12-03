import type { CheckResult } from "@/lib/schema/check";
import { PLATFORM_LABEL } from "./check-state";

// Soạn sẵn đơn báo cáo shop đáng ngờ (SAA-38, E5 "hành động thay người dùng"). Chỉ dựng từ dữ liệu đã kiểm chứng
// trong kết quả (dấu hiệu + nguồn), không thêm lời kết tội: gọi là "dấu hiệu", người dùng tự quyết có gửi hay không.

/** Có nên mời người dùng báo cáo không: kết luận Đừng mua, hoặc có dấu hiệu mức nặng. */
export function shouldOfferReport(r: CheckResult): boolean {
  return r.scam_signals.length > 0 && (r.verdict === "dung_mua" || r.scam_signals.some((s) => s.severity === "nang"));
}

const SEVERITY = { nang: "nặng", vua: "vừa", nhe: "nhẹ" } as const;

const at = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });

export function reportDraft(r: CheckResult, shareUrl?: string): string {
  const p = r.product;
  const src = new Map(r.sources.map((s) => [s.id, s]));
  const checkedAt = r.sources[0]?.fetched_at;
  const lines = [
    `Báo cáo sản phẩm có dấu hiệu lừa đảo${p.platform !== "khac" ? ` trên ${PLATFORM_LABEL[p.platform]}` : ""}`,
    "",
    `Sản phẩm: ${p.name}`,
    p.url ? `Link: ${p.url}` : undefined,
    p.seller_name ? `Người bán: ${p.seller_name}` : undefined,
    p.price ? `Giá đang bán: ${p.price.vnd.toLocaleString("de-DE")} đ` : undefined,
    "",
    "Dấu hiệu:",
    ...r.scam_signals.map((s) => {
      // Nguồn không phải trang web (chữ đọc từ ảnh người dùng gửi, F4) ghi bằng chữ.
      const urls = s.source_ids.map((id) => src.get(id)).map((x) => (x?.kind === "anh_chup" ? "ảnh chụp màn hình" : x?.url)).filter(Boolean);
      return `- ${s.evidence} (mức ${SEVERITY[s.severity]}${urls.length ? `; nguồn: ${urls.join(", ")}` : ""})`;
    }),
    "",
    `Kiểm tra bằng TuTin${checkedAt ? ` lúc ${at(checkedAt)}` : ""}${shareUrl ? `: ${shareUrl}` : ""}.`,
    "Đề nghị kiểm tra và gỡ sản phẩm nếu vi phạm.",
  ];
  return lines.filter((l) => l !== undefined).join("\n");
}

/** Nơi gửi: sàn thì báo ngay trong app của sàn; trang web riêng thì gửi cộng đồng chống lừa đảo. Đã kiểm link mở được (30/11/2026). */
export function reportTargets(platform: CheckResult["product"]["platform"]): { label: string; href?: string; note: string }[] {
  if (platform !== "khac")
    return [
      {
        label: `Báo cáo trong app ${PLATFORM_LABEL[platform]}`,
        note: `Mở trang sản phẩm trong app ${PLATFORM_LABEL[platform]}, tìm mục Báo cáo (thường ở nút ba chấm), chọn lý do rồi dán nội dung đã chép.`,
      },
    ];
  return [
    { label: "Gửi chongluadao.vn", href: "https://chongluadao.vn/report", note: "Dự án cộng đồng nhận báo cáo trang web lừa đảo." },
    { label: "Tra cứu trên tinnhiemmang.vn", href: "https://tinnhiemmang.vn/website-lua-dao", note: "Danh sách trang lừa đảo của Trung tâm Giám sát an toàn không gian mạng quốc gia (NCSC)." },
  ];
}
