// Synthetic Vietnamese review generator: varied tone, length, product-specific aspects and a realistic 1–5★ spread.
// All output is SYNTHETIC demo text (is_synthetic=true), never presented as genuine customer opinion.
import { stripDiacritics } from '../utils/text.js';

// ---- generic aspects (apply to every product) ----
const G = {
  delivery: {
    pos: ['Giao hàng nhanh, đặt hôm trước hôm sau có luôn', 'Ship nhanh hơn dự kiến', 'Shipper gọi trước khi giao, rất lịch sự', 'Giao trong ngày, đóng gói gọn gàng'],
    neg: ['Giao hàng chậm, chờ gần 5 ngày mới tới', 'Shop báo giao 2 ngày mà gần tuần mới nhận được', 'Đơn bị giao nhầm địa chỉ, phải gọi mấy lần', 'Vận chuyển ẩu, hàng đến nơi bị móp hộp'],
  },
  packaging: {
    pos: ['Đóng gói kỹ, có chống sốc đàng hoàng', 'Hộp nguyên seal, không móp méo', 'Gói cẩn thận, bóc ra rất ưng', 'Có kèm túi và hóa đơn đầy đủ'],
    neg: ['Đóng gói sơ sài, chỉ bọc một lớp mỏng', 'Hộp rách góc, nhìn như hàng đã qua tay người khác', 'Thiếu phụ kiện so với mô tả', 'Bóc ra thấy bụi bẩn, không như hàng mới'],
  },
  price: {
    pos: ['Giá hợp lý so với mặt bằng chung', 'Mua đúng lúc giảm giá nên khá hời', 'Tầm giá này thì quá ổn', 'So với mấy shop khác thì rẻ hơn mà chất lượng vẫn ổn'],
    neg: ['Giá hơi cao so với chất lượng nhận được', 'Mua xong thấy shop khác bán rẻ hơn', 'Tiền nào của nấy, không có gì nổi bật', 'Hơi đắt cho thứ nhận được'],
  },
  service: {
    pos: ['Shop tư vấn nhiệt tình, trả lời tin nhắn nhanh', 'Có vấn đề nhắn shop là xử lý ngay', 'Shop hỗ trợ đổi size/màu rất nhanh gọn', 'Bạn bán hàng dễ thương, giải đáp kỹ trước khi mua'],
    neg: ['Nhắn tin shop cả ngày không ai trả lời', 'Hỏi về bảo hành thì shop né tránh', 'Thái độ shop không tốt khi mình phản ánh', 'Shop hứa hỗ trợ nhưng sau đó im lặng'],
  },
  match: {
    pos: ['Hàng đúng như mô tả và hình ảnh', 'Thực tế còn đẹp hơn trong ảnh', 'Đúng mẫu, đúng màu mình đặt', 'Y như quảng cáo, không có gì để chê'],
    neg: ['Hàng khác khá nhiều so với hình quảng cáo', 'Màu sắc thực tế không giống ảnh', 'Mô tả một đằng, nhận được một nẻo', 'Nghi ngờ không phải hàng chính hãng như shop nói'],
  },
};

// ---- product-specific aspects ----
const S = {
  tws: { pos: ['Pin trâu, dùng cả ngày không hết', 'Kết nối iPhone ổn định, không đứt quãng', 'Mic đàm thoại rõ, họp online ngon', 'Bass đầm, nghe nhạc rất đã', 'Đeo vừa tai, chạy bộ không rơi'], neg: ['Pin tụt nhanh hơn quảng cáo nhiều', 'Mic bị rè, người bên kia nghe không rõ', 'Bluetooth hay đứt, nhất là khi để điện thoại trong túi', 'Đeo lâu đau tai', 'Chống ồn gần như không có tác dụng'] },
  over: { pos: ['Chụp tai êm, đeo cả buổi không mỏi', 'Âm thanh rộng, chi tiết tốt trong tầm giá', 'Pin dùng cả tuần mới sạc', 'Gập gọn, mang đi làm tiện'], neg: ['Kẹp đầu hơi chặt, đeo lâu nhức', 'Âm thanh bị ù, bass lấn vocal', 'Bản lề kêu lạch cạch sau vài tuần', 'Độ trễ khi xem video khá rõ'] },
  speaker: { pos: ['Loa to, nghe rõ cả ngoài sân', 'Pin dùng được cả buổi picnic', 'Chống nước tốt, để cạnh hồ bơi vẫn ok', 'Thiết kế gọn, âm bass bất ngờ'], neg: ['Âm lượng cao là bị rè', 'Pin yếu hơn công bố, chưa tới nửa thời gian', 'Kết nối hay mất, phải ghép lại', 'Vỏ loa dễ trầy'] },
  wired: { pos: ['Cắm là dùng, không lo hết pin', 'Âm thanh trong, giá mềm', 'Dây chắc, không bị rối', 'Mic nói chuyện ổn'], neg: ['Dây mỏng, dùng vài tuần đã đứt ngầm', 'Một bên tai nhỏ hơn bên kia', 'Jack cắm bị lỏng', 'Âm thanh khá chói tai'] },
  powerbank: { pos: ['Sạc đầy được điện thoại gần 4 lần', 'Sạc nhanh thật, nhỏ gọn bỏ túi', 'Có đèn báo pin rõ ràng', 'Hai cổng ra, sạc cùng lúc được 2 máy'], neg: ['Dung lượng thực tế thấp hơn ghi trên vỏ', 'Dùng một lúc là nóng máy', 'Sạc rất lâu mới đầy', 'Vỏ nhựa bóng, dễ xước'] },
  phone: { pos: ['Màn hình đẹp, pin dùng được cả ngày', 'Máy mượt, vuốt chạm nhạy', 'Camera chụp ổn, màu tươi', 'Sạc nhanh, ít nóng máy'], neg: ['Máy hơi nóng khi chơi game lâu', 'Pin tụt nhanh hơn kỳ vọng', 'Camera chụp thiếu sáng bị nhiễu', 'Loa ngoài hơi nhỏ'] },
  tablet: { pos: ['Màn hình lớn xem phim rất sướng', 'Học online mượt, pin trâu', 'Nhẹ, cầm lâu không mỏi tay'], neg: ['Loa nhỏ, xem phim phải đeo tai nghe', 'Hay giật khi mở nhiều ứng dụng', 'Sạc hơi chậm'] },
  laptop: { pos: ['Máy chạy nhanh, mở nhiều tab vẫn mượt', 'Bàn phím gõ êm, màn hình sắc nét', 'Mỏng nhẹ, mang đi học tiện'], neg: ['Quạt kêu to khi chạy nặng', 'Pin chỉ được khoảng 3 tiếng', 'Bản lề hơi lỏng sau vài tuần'] },
  phoneacc: { pos: ['Kết nối nhanh, dùng ổn định', 'Thiết kế đẹp, cầm chắc tay', 'Hợp với điện thoại của mình'], neg: ['Hay bị mất kết nối', 'Hoàn thiện hơi rẻ tiền', 'Pin xuống nhanh sau vài tuần'] },
  purifier: { pos: ['Chạy êm, mở ban đêm vẫn ngủ ngon', 'Dùng vài ngày thấy không khí trong phòng dễ chịu hẳn', 'Thay lọc dễ, có báo khi cần thay', 'Phòng ngủ hơn 20m² chạy vẫn ổn'], neg: ['Ồn hơn thông số công bố', 'Phòng 25m² mà chạy chưa hiệu quả', 'Màng lọc thay thế khó mua', 'Đèn báo sáng chói, ban đêm phải che lại'] },
  robovac: { pos: ['Hút sạch, lau nhà tiện hơn mình nghĩ', 'Vẽ bản đồ chính xác, ít kẹt', 'Pin chạy hết căn hộ vẫn còn dư'], neg: ['Hay mắc kẹt dưới gầm ghế', 'Lau nhà chưa sạch, chỉ như lau ẩm', 'App kết nối chập chờn'] },
  airfryer: { pos: ['Chiên giòn đều, ít dầu, ăn nhẹ bụng', 'Dễ vệ sinh, rổ chống dính tốt', 'Làm gà nướng ngon bất ngờ'], neg: ['Có mùi nhựa lúc dùng đầu tiên', 'Lớp chống dính bong sau vài lần rửa', 'Quạt hơi ồn'] },
  ricecooker: { pos: ['Cơm chín đều, dẻo, giữ ấm tốt', 'Lòng nồi dày, nấu không bị khê', 'Nhiều chế độ nấu tiện lợi'], neg: ['Cơm hơi nhão ở lần đầu', 'Nắp đậy hơi lỏng, trào nước', 'Nút bấm cứng'] },
  fan: { pos: ['Gió mạnh, êm, ngủ không bị ồn', 'Lắp ráp dễ, chân đế chắc', 'Điều khiển từ xa nhạy'], neg: ['Chạy lâu hơi kêu', 'Chân đế hơi lung lay', 'Lắp ráp khó, hướng dẫn sơ sài'] },
  keyboard: { pos: ['Gõ êm tay, phản hồi rất đã', 'Kết nối nhanh, không bị trễ khi chơi game', 'Đèn nền đẹp, keycap chắc chắn', 'Gọn, mang đi làm tiện'], neg: ['Gõ ồn hơn mô tả', 'Thỉnh thoảng bị mất kết nối Bluetooth', 'Một vài phím bị lỏng sau vài tuần', 'Pin tụt nhanh khi bật đèn'] },
  mouse: { pos: ['Cầm vừa tay, di chuột mượt', 'Pin dùng cả tháng chưa phải thay', 'Click êm, không ồn khi làm văn phòng', 'Kết nối 2.4G nhạy'], neg: ['Bánh xe cuộn hơi sượng', 'Thỉnh thoảng bị giật con trỏ', 'Nút bên bấm không nhạy', 'Vỏ nhựa nhanh bóng, dễ bám vân tay'] },
  deskacc: { pos: ['Chắc chắn, thiết kế gọn gàng', 'Cắm là nhận ngay, không cần cài đặt', 'Làm việc lâu không bị nóng', 'Giúp bàn làm việc gọn hơn nhiều'], neg: ['Nóng máy khi dùng lâu', 'Cổng cắm hơi chặt, khó rút', 'Chất liệu mỏng hơn mình nghĩ', 'Chất lượng hình ảnh dưới mức mong đợi'] },
  beauty: { pos: ['Lên màu đẹp, bền cả ngày', 'Thấm nhanh, không bết dính', 'Mùi nhẹ dễ chịu, không kích ứng', 'Dùng 2 tuần thấy da cải thiện rõ'], neg: ['Hơi châm chích da nhạy cảm', 'Dùng xong không thấy khác biệt', 'Lên màu không giống swatch', 'Mùi hơi nồng, dùng không quen'] },
  fragrance: { pos: ['Mùi sang, lưu hương được cả buổi', 'Đóng chai đẹp, xịt mịn', 'Hợp đi làm, không quá nồng'], neg: ['Lưu hương kém, chỉ 1–2 tiếng', 'Mùi khác hẳn lúc thử ở cửa hàng', 'Vòi xịt hơi bị tắc'] },
  home: { pos: ['Chất liệu dày dặn, làm bếp rất thích', 'Thiết kế gọn, tiết kiệm diện tích', 'Dùng bền, rửa dễ', 'Trang trí lên nhà đẹp hẳn'], neg: ['Bị trầy xước sau vài lần dùng', 'Có mùi lạ khi mới mở hộp', 'Lắp ráp hơi khó, thiếu ốc', 'Kích thước nhỏ hơn mình tưởng'] },
  grocery: { pos: ['Hạn sử dụng còn dài, hàng tươi mới', 'Đóng gói kín, vị ngon', 'Nhà mình ăn hết nhanh, sẽ mua lại'], neg: ['Hạn sử dụng hơi ngắn', 'Bao bì bị rách khi nhận', 'Vị không như kỳ vọng', 'Hàng bị vón cục'] },
  apparel: { pos: ['Form đẹp, mặc lên ra dáng', 'Chất vải mềm, thoáng mát', 'Đường may chắc chắn, không chỉ thừa', 'Đúng size, mặc rất vừa'], neg: ['Size nhỏ hơn bảng size', 'Vải mỏng hơn mong đợi', 'Đường chỉ sổ sau lần giặt đầu', 'Màu phai nhẹ sau khi giặt'] },
  shoes: { pos: ['Đi êm chân, đi cả ngày không mỏi', 'Form chuẩn, đế bám tốt', 'Kiểu dáng đẹp, dễ phối đồ'], neg: ['Đế hơi cứng, đi lâu đau chân', 'Size lệch so với bảng size', 'Keo dán bong ở mũi giày sau 2 tuần'] },
  watch: { pos: ['Mặt đồng hồ đẹp, dây đeo thoải mái', 'Chạy chuẩn giờ, chống nước ổn', 'Nhìn sang hơn giá tiền'], neg: ['Dây hơi cứng, đeo lâu cấn tay', 'Chạy sai vài phút mỗi tuần', 'Kính bị xước nhanh'] },
  accessory: { pos: ['Chất liệu đẹp, hoàn thiện tỉ mỉ', 'Nhỏ gọn nhưng đựng được nhiều', 'Làm quà tặng được tặng ai cũng thích'], neg: ['Khóa kéo hơi yếu', 'Màu sắc hơi khác ảnh', 'Chất liệu không như kỳ vọng'] },
  sports: { pos: ['Dùng tập hằng ngày rất bền', 'Chắc chắn, cầm đầm tay', 'Phù hợp người mới tập'], neg: ['Chất lượng nhựa hơi rẻ', 'Hơi nhẹ so với mô tả', 'Bị trầy lớp sơn sau vài buổi tập'] },
  dogfood: { pos: ['Boss nhà mình ăn hết sạch bát', 'Hạt vừa miệng, lông mượt hơn sau 2 tuần', 'Đóng gói kín, không bị ẩm'], neg: ['Bé nhà mình không chịu ăn', 'Có mùi hơi nồng', 'Một số hạt bị vỡ vụn'] },
  litter: { pos: ['Vón cục tốt, ít bụi', 'Khử mùi hiệu quả', 'Mèo nhà mình dùng ngay không phản ứng'], neg: ['Bụi khá nhiều khi đổ', 'Vón cục không chắc', 'Mùi hương hơi nồng, mèo không thích'] },
  petbed: { pos: ['Mềm mại, bé nằm là ngủ luôn', 'Giặt máy được, nhanh khô', 'Kích thước vừa với bé nhà mình'], neg: ['Nhỏ hơn mình tưởng', 'Lớp lót xẹp sau vài lần giặt', 'Bé không thích nằm'] },
  cattree: { pos: ['Chắc chắn, mèo leo trèo rất mê', 'Lắp ráp dễ, trụ cào bền', 'Nhiều tầng, nhiều bé cùng chơi được'], neg: ['Hơi lung lay khi mèo nhảy mạnh', 'Lắp ráp mất nhiều thời gian', 'Thảm bọc bị tưa nhanh'] },
};

const KEY_BY_LABEL = {
  'Tai nghe Bluetooth True Wireless': 'tws', 'Tai nghe chụp tai Bluetooth': 'over', 'Loa Bluetooth': 'speaker', 'Tai nghe có dây': 'wired', 'Sạc dự phòng': 'powerbank',
  'Điện thoại': 'phone', 'Máy tính bảng': 'tablet', Laptop: 'laptop', 'Phụ kiện điện thoại': 'phoneacc',
  'Máy lọc không khí': 'purifier', 'Robot hút bụi lau nhà': 'robovac', 'Nồi chiên không dầu': 'airfryer', 'Nồi cơm điện': 'ricecooker', 'Quạt đứng': 'fan',
  'Bàn phím cơ': 'keyboard', 'Chuột không dây': 'mouse', 'Giá đỡ laptop': 'deskacc', 'Hub USB-C': 'deskacc', Webcam: 'deskacc',
  'Trang điểm': 'beauty', 'Chăm sóc da': 'beauty', 'Nước hoa': 'fragrance', 'Nội thất': 'home', 'Trang trí nhà': 'home', 'Dụng cụ nhà bếp': 'home', 'Thực phẩm': 'grocery',
  'Áo sơ mi nam': 'apparel', 'Áo nữ': 'apparel', 'Đầm nữ': 'apparel', 'Giày nam': 'shoes', 'Giày nữ': 'shoes', 'Đồng hồ nam': 'watch', 'Đồng hồ nữ': 'watch',
  'Túi nữ': 'accessory', 'Trang sức nữ': 'accessory', 'Kính mát': 'accessory', 'Phụ kiện thể thao': 'sports',
  'Hạt dinh dưỡng cho chó': 'dogfood', 'Cát vệ sinh cho mèo': 'litter', 'Giường thú cưng': 'petbed', 'Cây cào móng cho mèo': 'cattree',
};

const OPEN = {
  5: ['Quá ưng luôn!', 'Mua lần này đúng là không thất vọng.', 'Hài lòng 10 điểm.', 'Cuối cùng cũng tìm được món ưng ý.', 'Dùng thử rồi mới dám review:', 'Đáng đồng tiền bát gạo.', 'Mình mua tặng và người nhận rất thích.', ''],
  4: ['Nhìn chung là ổn.', 'Khá hài lòng.', 'Mua về dùng thử, kết quả tốt.', 'Đáng mua trong tầm giá.', 'Tạm ưng.', ''],
  3: ['Cũng tạm được.', 'Mua về dùng thấy bình thường.', 'Được cái này mất cái kia.', 'Chưa biết nói sao, điểm trung bình.', 'Tạm chấp nhận.'],
  2: ['Hơi thất vọng.', 'Không như mong đợi.', 'Mua về mới thấy không hợp.', 'Chất lượng chưa tương xứng.'],
  1: ['Rất thất vọng!', 'Không nên mua.', 'Tệ hơn mình nghĩ nhiều.', 'Mua về hối hận.', 'Cảnh báo mọi người:', 'Trải nghiệm tệ.'],
};
const CLOSE = {
  5: ['Sẽ ủng hộ shop tiếp.', 'Recommend nha mọi người.', 'Giới thiệu cho bạn bè rồi.', 'Cho 5 sao xứng đáng.', 'Sẽ mua lại.', '', '', ''],
  4: ['Trừ 1 sao vì vài điểm nhỏ.', 'Nhìn chung vẫn nên mua.', 'Có thể cân nhắc.', '', ''],
  3: ['Cho 3 sao, hy vọng shop cải thiện.', 'Tùy nhu cầu mà cân nhắc.', 'Chắc không mua lại.', ''],
  2: ['Cho 2 sao thôi.', 'Mong shop xem lại chất lượng.', 'Cân nhắc kỹ trước khi mua.', ''],
  1: ['Không recommend.', 'Sẽ không bao giờ quay lại.', 'Mong người mua sau cẩn thận.', 'Đã liên hệ đổi trả nhưng chưa được giải quyết.', ''],
};
const WHEN = ['Dùng được 3 ngày rồi,', 'Mới dùng 1 tuần,', 'Dùng khoảng 2 tuần,', 'Sau 1 tháng sử dụng,', 'Đặt từ tuần trước,', 'Nhận hàng hôm qua,'];
const EMOJI = ['👍', '❤️', '😊', '🥰', '👌', '🔥'];
const SAD = ['😞', '😡', '😤', '🙁'];

const pick = (r, a) => a[Math.floor(r.next() * a.length)];
const sample = (r, a, n) => r.shuffle(a).slice(0, n);

/** Rating distribution centred on `mean` but always with a real spread across 1–5★. */
export function sampleRating(r, mean) {
  const w = [1, 2, 3, 4, 5].map((k) => [k, Math.exp(-((k - mean) ** 2) / (2 * 0.95 ** 2)) + 0.045]);
  return r.weighted(w);
}

export function reviewText(r, product, rating) {
  const key = KEY_BY_LABEL[product.type_label];
  const spec = S[key] || { pos: [], neg: [] };
  // one aspect per GROUP so a review never praises and complains about the same thing
  const groups = ['spec', 'spec', 'delivery', 'packaging', 'price', 'service', 'match'];
  const usedGroups = new Set();
  const take = (kind) => {
    const free = groups.filter((g) => !usedGroups.has(g) && (g !== 'spec' || (spec[kind] || []).length));
    const g = free.length ? pick(r, free) : 'match'; usedGroups.add(g);
    return pick(r, g === 'spec' ? spec[kind] : G[g][kind]);
  };
  const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const parts = []; // [text, kind]
  const pos = (n) => { for (let i = 0; i < n; i++) parts.push([take('pos'), 'pos']); };
  const neg = (n) => { for (let i = 0; i < n; i++) parts.push([take('neg'), 'neg']); };
  if (rating === 5) pos(r.int(1, 3));
  else if (rating === 4) { pos(r.int(1, 2)); if (r.chance(0.45)) neg(1); }
  else if (rating === 3) { pos(1); neg(1); }
  else if (rating === 2) { if (r.chance(0.35)) pos(1); neg(r.int(1, 2)); }
  else neg(r.int(1, 3));
  if (r.next() < 0.28) parts.splice(1); // some reviews are only a few words
  const sentences = parts.map(([t, kind], i) => {
    const hadPos = parts.slice(0, i).some((x) => x[1] === 'pos');
    if (kind === 'neg' && hadPos) return rating === 3 ? `Nhưng ${lower(t)}` : `Tuy nhiên, ${lower(t)}`;
    if (kind === 'pos' && rating <= 2) return `Được cái ${lower(t)}`;
    return t;
  });
  const bits = [];
  const open = pick(r, OPEN[rating]); if (open && r.chance(0.7)) bits.push(open);
  if (r.chance(0.25)) bits.push(pick(r, WHEN));
  bits.push(...sentences.map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)));
  const close = pick(r, CLOSE[rating]); if (close && r.chance(0.7)) bits.push(close);
  let text = bits.join(' ').replace(/\s+/g, ' ').replace(/\.\s*\./g, '.').trim();
  text = text.replace(/(^|[.!?]\s)([a-zà-ỹ])/g, (m, x, y) => x + y.toUpperCase());
  if (rating >= 4 && r.chance(0.28)) text += ` ${pick(r, EMOJI)}`;
  if (rating <= 2 && r.chance(0.2)) text += ` ${pick(r, SAD)}`;
  if (r.chance(0.07)) text = stripDiacritics(text).toLowerCase();
  if (r.chance(0.04)) text = text.toUpperCase().slice(0, 140);
  return text;
}
