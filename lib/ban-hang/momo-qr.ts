import QRCode from "qrcode";
import type { MomoPayment } from "./momo";

/** Ảnh QR (SVG) cho thanh toán còn chờ: từ dữ liệu QR MoMo trả về, không có thì từ link thanh toán. */
export async function withQr(p: MomoPayment) {
  const data = p.status === "cho_thanh_toan" ? (p.qr_data ?? p.pay_url) : null;
  const qr_svg = data ? await QRCode.toString(data, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1d2a33", light: "#ffffff" } }) : null;
  return { ...p, qr_svg };
}
export type MomoPaymentView = Awaited<ReturnType<typeof withQr>>;
