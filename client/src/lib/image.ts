export interface Img { mimeType: string; data: string; preview: string }

/** Downscale a screenshot to <=1280px JPEG so uploads stay small and fast. */
export async function fileToImage(file: File, maxSide = 1280): Promise<Img> {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Chỉ hỗ trợ ảnh PNG, JPEG hoặc WebP.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Không đọc được ảnh.')); i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const g = c.getContext('2d'); if (!g) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const preview = c.toDataURL('image/jpeg', 0.85);
    return { mimeType: 'image/jpeg', data: preview.split(',')[1], preview };
  } finally { URL.revokeObjectURL(url); }
}

