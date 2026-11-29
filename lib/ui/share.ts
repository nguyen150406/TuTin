// Nút "Chia sẻ" từ app khác trên Android (SAA-43): Web Share Target gửi title / text / url.
// Shopee, TikTok thường để link trong `text` ("Xem … tại Shopee! https://s.shopee.vn/…"), `url` trống;
// app khác thì ngược lại. Gộp lại thành một chuỗi cho ô nhập, bỏ phần trùng; runner tự tách link và tên.

export function shareToQuery(p: { title?: string | null; text?: string | null; url?: string | null }): string {
  const parts: string[] = [];
  for (const raw of [p.title, p.text, p.url]) {
    const s = raw?.trim();
    if (!s) continue;
    if (parts.some((x) => x.includes(s))) continue;
    // Phần mới chứa trọn phần cũ (vd text có cả title) → thay phần cũ.
    for (let i = parts.length - 1; i >= 0; i--) if (s.includes(parts[i])) parts.splice(i, 1);
    parts.push(s);
  }
  return parts.join(" ").replace(/\s+/g, " ").slice(0, 2000);
}
