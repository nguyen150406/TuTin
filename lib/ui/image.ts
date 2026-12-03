// F4 dán ảnh chụp màn hình: nén ảnh ngay trên trình duyệt trước khi gửi (spec 03/12 mục 5: JPEG, ≤ 1 MB, cạnh dài ≤ 1600 px).
// Ảnh chỉ gửi kèm một lượt kiểm, server không lưu.

export const MAX_SIDE = 1600;
/** Chữ server lưu vào bản ghi khi người dùng chỉ gửi ảnh (ảnh không được lưu). */
export const IMAGE_ONLY_INPUT = "(ảnh chụp màn hình)";
/** ≈ 1 MB sau khi giải base64; server nhận tối đa 1.500.000 ký tự. */
export const MAX_IMAGE_CHARS = 1_398_000;

export function fitSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const k = max / long;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

/** Số byte của ảnh trong data URI (để hiện "230 KB"). */
export function dataUriBytes(uri: string): number {
  const b64 = uri.slice(uri.indexOf(",") + 1);
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

export class ImageError extends Error {}

async function decode(file: Blob): Promise<{ src: CanvasImageSource; width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const b = await createImageBitmap(file);
      return { src: b, width: b.width, height: b.height };
    } catch {
      // Safari cũ không giải được một số định dạng bằng createImageBitmap → thử thẻ <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { src: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ảnh người dùng chọn / dán → data URI JPEG đã thu nhỏ, ≤ MAX_IMAGE_CHARS. */
export async function compressImage(file: Blob): Promise<string> {
  if (!file.type.startsWith("image/")) throw new ImageError("Đây không phải ảnh. Bạn chọn ảnh chụp màn hình nhé.");
  let img;
  try {
    img = await decode(file);
  } catch {
    throw new ImageError("Trình duyệt chưa mở được ảnh này. Bạn thử chụp lại màn hình nhé.");
  }
  const { width, height } = fitSize(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageError("Trình duyệt chưa xử lý được ảnh. Bạn gõ tên sản phẩm nhé.");
  ctx.fillStyle = "#fff"; // PNG trong suốt → nền trắng khi đổi sang JPEG
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img.src, 0, 0, width, height);
  for (const q of [0.85, 0.72, 0.6, 0.5]) {
    const uri = canvas.toDataURL("image/jpeg", q);
    if (uri.length <= MAX_IMAGE_CHARS) return uri;
  }
  throw new ImageError("Ảnh quá lớn. Bạn cắt bớt phần thừa rồi thử lại nhé.");
}
