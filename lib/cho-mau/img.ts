// Ảnh sản phẩm Chợ Mẫu: dùng thẳng CDN của Tiki (nguồn dữ liệu), không tải về server mình.
// Đường dẫn lưu dạng "ts/product/…/x.jpg"; CDN tự thu nhỏ theo kích thước trong URL và trả webp.

export type ImgSize = 200 | 400 | 750;

export function imgUrl(path: string, size: ImgSize = 400): string {
  return `https://salt.tikicdn.com/cache/${size}x${size}/${path}.webp`;
}
