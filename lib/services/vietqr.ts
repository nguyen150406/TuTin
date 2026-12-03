// QR Decoder nội bộ (Data Strategy mục 5.1, 9: decode_qr – offline, không tự mở URL / chuyển tiền).
// Ảnh QR được giải mã NGAY TRÊN TRÌNH DUYỆT (components/qr-input.tsx, jsQR) – ảnh không rời máy người dùng;
// server chỉ nhận chuỗi payload và phân tích ở đây theo chuẩn EMVCo / NAPAS VietQR.

export type TlvMap = Map<string, string>;

/** Tách chuỗi TLV kiểu EMVCo: ID(2) + độ dài(2) + giá trị. Sai định dạng → undefined. */
export function parseTlv(s: string): TlvMap | undefined {
  const out: TlvMap = new Map();
  let i = 0;
  while (i < s.length) {
    if (i + 4 > s.length) return undefined;
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(len) || len < 0) return undefined;
    const v = s.slice(i + 4, i + 4 + len);
    if (v.length !== len) return undefined;
    out.set(id, v);
    i += 4 + len;
  }
  return out;
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) – thẻ 63 của EMVCo. */
export function crc16(s: string): string {
  let crc = 0xffff;
  for (const ch of new TextEncoder().encode(s)) {
    crc ^= ch << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type DecodedQr =
  | {
      kind: "vietqr";
      crc_ok: boolean;
      /** 11 = QR tĩnh (người trả tự nhập tiền), 12 = QR động (có sẵn số tiền). */
      dynamic: boolean;
      bin: string;
      /** Số tài khoản / số thẻ – GIỮ NGUYÊN số 0 đầu. Giá trị thô: không log, không gửi LLM. */
      account: string;
      to_card: boolean;
      amount_vnd?: number;
      currency?: string;
      country?: string;
      name?: string;
      purpose?: string;
    }
  | { kind: "emv_other"; crc_ok: boolean; note: string }
  | { kind: "url"; url: string }
  | { kind: "text"; text: string };

const NAPAS_GUID = "A000000727";

export function decodeQrPayload(payload: string): DecodedQr {
  const s = payload.trim();
  if (/^https?:\/\//i.test(s)) return { kind: "url", url: s };
  // Link không ghi https:// (vd "shopee-hoantien.xyz/nhan-tien"): đuôi tên miền phải là chữ để "1.250.000" không thành link.
  if (/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(s)) return { kind: "url", url: `https://${s}` };
  if (!/^000201/.test(s)) return { kind: "text", text: s.slice(0, 500) };
  const tlv = parseTlv(s);
  // Bắt đầu như mã thanh toán EMVCo nhưng sai cấu trúc: mã bị cắt / hỏng / sửa – không phải "mã chỉ chứa chữ".
  if (!tlv) return { kind: "emv_other", crc_ok: false, note: "Mã QR thanh toán bị hỏng hoặc không đọc đủ – không kiểm được người nhận và số tiền" };
  const crcTag = tlv.get("63");
  const crc_ok = Boolean(crcTag && s.endsWith(crcTag) && crc16(s.slice(0, s.length - 4)) === crcTag.toUpperCase());
  const mai = tlv.get("38");
  const sub = mai ? parseTlv(mai) : undefined;
  if (!sub || sub.get("00") !== NAPAS_GUID) return { kind: "emv_other", crc_ok, note: "Mã QR thanh toán không theo chuẩn VietQR (NAPAS)" };
  const org = sub.get("01") ? parseTlv(sub.get("01")!) : undefined;
  const bin = org?.get("00") ?? "";
  const account = org?.get("01") ?? "";
  if (!/^\d{6}$/.test(bin) || !account) return { kind: "emv_other", crc_ok, note: "Mã VietQR thiếu mã ngân hàng hoặc số tài khoản" };
  const amountRaw = tlv.get("54");
  const amount = amountRaw && /^\d+(\.\d+)?$/.test(amountRaw) ? Math.round(Number(amountRaw)) : undefined;
  const add = tlv.get("62") ? parseTlv(tlv.get("62")!) : undefined;
  return {
    kind: "vietqr",
    crc_ok,
    dynamic: tlv.get("01") === "12",
    bin,
    account,
    to_card: sub.get("02") === "QRIBFTTC",
    amount_vnd: amount && amount > 0 ? amount : undefined,
    currency: tlv.get("53"),
    country: tlv.get("58"),
    name: tlv.get("59")?.trim() || undefined,
    purpose: add?.get("08")?.trim() || undefined,
  };
}

/** Dựng payload VietQR (dùng cho dữ liệu kiểm thử / demo mô phỏng – không phải tài khoản thật). */
export function buildVietQr(p: { bin: string; account: string; amount?: number; purpose?: string; name?: string; toCard?: boolean }): string {
  const f = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;
  const org = f("00", p.bin) + f("01", p.account);
  const mai = f("00", NAPAS_GUID) + f("01", org) + f("02", p.toCard ? "QRIBFTTC" : "QRIBFTTA");
  let s = f("00", "01") + f("01", p.amount ? "12" : "11") + f("38", mai) + f("53", "704");
  if (p.amount) s += f("54", String(p.amount));
  s += f("58", "VN");
  if (p.name) s += f("59", p.name);
  if (p.purpose) s += f("62", f("08", p.purpose));
  s += "6304";
  return s + crc16(s);
}
