// English product-name words -> Vietnamese keywords, appended to the search index so Vietnamese queries find sample products with English names.
const G = {
  pan: 'chảo', wok: 'chảo', skillet: 'chảo', knife: 'dao', fork: 'nĩa', spoon: 'muỗng thìa', spatula: 'xẻng nấu ăn', cup: 'cốc ly', mug: 'cốc ly', glass: 'ly kính', bowl: 'bát tô', plate: 'đĩa', tray: 'khay',
  pot: 'nồi', kettle: 'ấm đun nước', teapot: 'ấm trà', blender: 'máy xay', grater: 'dụng cụ bào', rack: 'kệ giá', lamp: 'đèn', table: 'bàn', chair: 'ghế', sofa: 'ghế sofa', bed: 'giường', sink: 'bồn rửa', bathroom: 'phòng tắm',
  shirt: 'áo sơ mi áo', dress: 'đầm váy', top: 'áo', shoes: 'giày', shoe: 'giày', sneakers: 'giày thể thao', trainers: 'giày thể thao', boots: 'giày bốt', heels: 'giày cao gót', sandals: 'dép sandal',
  watch: 'đồng hồ', bag: 'túi xách', handbag: 'túi xách', purse: 'ví túi', sunglasses: 'kính mát kính râm', glasses: 'kính', necklace: 'dây chuyền trang sức', earring: 'hoa tai trang sức', ring: 'nhẫn trang sức', bracelet: 'vòng tay trang sức',
  perfume: 'nước hoa', cologne: 'nước hoa', eau: 'nước hoa', lipstick: 'son môi', mascara: 'mascara', powder: 'phấn', foundation: 'kem nền', cream: 'kem dưỡng', lotion: 'kem dưỡng', moisturizer: 'kem dưỡng ẩm', serum: 'tinh chất serum', shampoo: 'dầu gội', soap: 'xà phòng',
  phone: 'điện thoại', iphone: 'điện thoại', tablet: 'máy tính bảng', ipad: 'máy tính bảng', laptop: 'máy tính xách tay laptop', charger: 'sạc', cable: 'cáp', case: 'ốp lưng', headphones: 'tai nghe', earphones: 'tai nghe', airpods: 'tai nghe', speaker: 'loa', camera: 'máy ảnh', keyboard: 'bàn phím', mouse: 'chuột',
  ball: 'bóng', football: 'bóng đá', basketball: 'bóng rổ', golf: 'gôn', tennis: 'quần vợt', racket: 'vợt', apple: 'táo', banana: 'chuối', kiwi: 'kiwi', orange: 'cam', lemon: 'chanh', juice: 'nước ép', milk: 'sữa', rice: 'gạo', coffee: 'cà phê', tea: 'trà',
  eggs: 'trứng', egg: 'trứng', chicken: 'gà', beef: 'thịt bò', fish: 'cá', potato: 'khoai tây', potatoes: 'khoai tây', onion: 'hành', onions: 'hành', pepper: 'ớt tiêu', tomato: 'cà chua', honey: 'mật ong', bread: 'bánh mì', cheese: 'phô mai', chocolate: 'sô cô la', cake: 'bánh', nuts: 'hạt', mayonnaise: 'sốt mayonnaise', ketchup: 'sốt cà chua', mustard: 'mù tạt', cooking: 'nấu ăn', oil: 'dầu ăn',
};
export function viKeywords(name = '') {
  const words = String(name).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const out = new Set();
  for (const w of words) { const hit = G[w] || G[w.replace(/s$/, '')]; if (hit) out.add(hit); }
  return [...out].join(' ');
}
