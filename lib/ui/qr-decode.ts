"use client";

import jsQR from "jsqr";

// Giải mã ảnh QR NGAY TRÊN TRÌNH DUYỆT (Data Strategy mục 9: decode_qr offline). Ảnh không được tải lên server:
// chỉ chuỗi payload (VietQR / link / chữ) được gửi đi để kiểm. Không tự mở link trong QR.

const MAX_SIDE = 1400;

async function toImageData(file: File, scale = 1): Promise<ImageData> {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)) * scale;
  const w = Math.max(1, Math.round(bitmap.width * ratio));
  const h = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ đọc ảnh");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, w, h);
}

/** Trả payload trong QR, hoặc undefined nếu không đọc được. Thử lại ở kích thước nhỏ hơn (ảnh chụp màn hình lớn). */
export async function decodeQrFile(file: File): Promise<string | undefined> {
  if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) return undefined;
  for (const scale of [1, 0.6, 0.35]) {
    const img = await toImageData(file, scale);
    const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    if (code?.data) return code.data.trim().slice(0, 1000);
  }
  return undefined;
}
