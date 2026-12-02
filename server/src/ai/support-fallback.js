// LLM-free answer for product questions ("cách dùng sản phẩm này?") when the model is unavailable.
// Built ONLY from the product-support tool output + generic, safe usage steps per product category.
import { executeTool } from './tools.js';

const GENERIC = {
  audio: ['Sạc đầy hộp sạc/thiết bị trước lần dùng đầu tiên.', 'Bật Bluetooth trên điện thoại, mở nắp hộp hoặc giữ nút nguồn để vào chế độ ghép nối (đèn nhấp nháy).', 'Chọn tên thiết bị trong danh sách Bluetooth để kết nối; lần sau sẽ tự kết nối lại.', 'Điều chỉnh âm lượng vừa phải (dưới ~60%) để bảo vệ thính giác.', 'Vệ sinh đầu tai nghe/màng loa bằng khăn khô, mềm; tránh nước nếu không có chuẩn chống nước.'],
  computing: ['Kết nối qua cáp USB/USB-C hoặc đầu thu 2.4G; với Bluetooth thì bật chế độ ghép nối rồi chọn trong cài đặt máy tính.', 'Thường không cần cài driver; phần mềm của hãng (nếu có) dùng để chỉnh đèn, DPI, phím tắt.', 'Sạc đầy trước khi dùng không dây lần đầu.', 'Tắt nguồn khi mang đi để tiết kiệm pin.'],
  'home-appliances': ['Đọc kỹ sách hướng dẫn, tháo hết màng bọc/xốp trước khi cắm điện.', 'Đặt máy trên mặt phẳng, chừa khoảng trống thông gió theo khuyến cáo.', 'Cắm vào ổ điện phù hợp điện áp, không dùng chung ổ với thiết bị công suất lớn.', 'Chọn chế độ phù hợp; với lần đầu có thể chạy thử không tải vài phút.', 'Vệ sinh/ thay bộ lọc định kỳ theo hướng dẫn; rút điện trước khi vệ sinh.'],
  'home-kitchen': ['Rửa sạch bằng nước ấm và nước rửa chén trước lần dùng đầu tiên.', 'Dùng đúng mục đích và nhiệt độ khuyến cáo trên bao bì.', 'Vệ sinh sau mỗi lần dùng, lau khô trước khi cất.', 'Để xa tầm tay trẻ em nếu có cạnh sắc hoặc bộ phận nóng.'],
  beauty: ['Thử trên một vùng da nhỏ (sau tai/cổ tay) 24 giờ trước khi dùng toàn mặt/toàn thân.', 'Làm sạch da trước khi dùng; lấy lượng vừa đủ theo hướng dẫn trên bao bì.', 'Ngưng dùng nếu thấy châm chích, đỏ rát kéo dài.', 'Đậy kín nắp, bảo quản nơi khô mát, tránh ánh nắng trực tiếp.'],
  fashion: ['Xem bảng size/ kích thước trên trang sản phẩm trước khi dùng hoặc đổi size.', 'Đọc nhãn giặt: giặt nhẹ, nước lạnh, không ngâm lâu với đồ dễ phai màu.', 'Phơi nơi thoáng, tránh nắng gắt; cất nơi khô để tránh ẩm mốc.'],
  pets: ['Cho thú cưng làm quen dần: trộn một phần sản phẩm mới với loại cũ trong 5–7 ngày (với thức ăn).', 'Làm theo định lượng trên bao bì theo cân nặng/độ tuổi.', 'Theo dõi phản ứng của thú cưng; ngưng dùng và hỏi bác sĩ thú y nếu bất thường.', 'Bảo quản kín, nơi khô ráo.'],
  'phones-tablets': ['Sạc đầy trước khi dùng, dùng củ sạc/cáp đạt chuẩn.', 'Khởi động và làm theo hướng dẫn thiết lập trên màn hình (ngôn ngữ, Wi-Fi, tài khoản).', 'Cập nhật phần mềm mới nhất trong Cài đặt.', 'Dán cường lực/ốp lưng để hạn chế trầy xước.'],
};

const t = (x) => (typeof x === 'string' ? x : x?.text || '');

function usageFromText(text) {
  const m = text.match(/H[ưu]ớng dẫn sử dụng\**\s*[:\n]?\s*([\s\S]{20,700}?)(?:\n\s*\*\*|$)/i);
  if (!m) return [];
  return m[1].split(/\n|(?<=\.)\s+(?=\d+\.)/).map((s) => s.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter((s) => s.length > 6).slice(0, 8);
}

export async function supportFallback(message, ctx) {
  const r = await executeTool('get_product_support_info', { question_topic: message.slice(0, 80) }, ctx, ['get_product_support_info']);
  if (!r.ok) return null;
  const d = r.result; const p = d.product;
  const fromShop = usageFromText(t(d.seller_description)); const fromCatalog = fromShop.length ? [] : usageFromText(t(d.catalog_description));
  const steps = fromShop.length ? fromShop : fromCatalog.length ? fromCatalog : GENERIC[p.category] || GENERIC['home-kitchen'];
  const source = fromShop.length ? 'theo mô tả của shop' : fromCatalog.length ? 'theo mô tả sản phẩm' : 'hướng dẫn chung cho loại sản phẩm này — hãy đối chiếu sách hướng dẫn đi kèm';
  const specs = Object.entries(p.specifications || {}).slice(0, 6).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
  const offer = d.offers.find((o) => o.viewing) || d.offers[0];
  const lines = [
    `**${p.name}**${p.brand ? ` · ${p.brand}` : ''}`, '',
    `**Cách sử dụng** (${source}):`, ...steps.map((s, i) => `${i + 1}. ${s}`),
    ...(specs.length ? ['', `**Thông số chính:** ${specs.join(' · ')}${p.specs_note ? ` _(${p.specs_note})_` : ''}`] : []),
    ...(d.shop_answered_faq.length ? ['', '**Shop đã trả lời:**', ...d.shop_answered_faq.slice(0, 2).map((f) => `- Hỏi: ${t(f.question)} — Đáp: ${t(f.shop_answer)}`)] : []),
    '', `**Bảo hành:** ${p.warranty_months ? `${p.warranty_months} tháng` : 'chưa có thông tin'}${offer ? ` · **Đổi trả:** ${offer.return_policy}` : ''}`,
    offer ? `**Tình trạng:** ${offer.in_stock ? `còn ${offer.stock} sản phẩm` : 'tạm hết hàng'} tại ${offer.seller} (${offer.listing_code}), giá ${offer.price_vnd.toLocaleString('vi-VN')}đ.` : '',
    '', 'Nếu bạn cần thông tin chi tiết hơn (cài đặt nâng cao, lỗi kỹ thuật, bảo hành), hãy nhắn "chuyển cho shop" khi trợ lý hoạt động lại, hoặc chat với shop trong ứng dụng.',
  ];
  return lines.filter((x) => x !== '').join('\n');
}
