// Verifies MONGODB_URI works and explains the usual Atlas mistakes. Never prints the password.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../server/package.json', import.meta.url));
const mongoose = require('mongoose');
import dns from 'node:dns';

const uri = process.env.MONGODB_URI;
if (!uri) { console.error('✗ Chưa có MONGODB_URI. Tạo tệp trustmart/.env với dòng MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/'); process.exit(1); }
const safe = uri.replace(/\/\/([^:]+):[^@]+@/, '//$1:****@');
console.log('Đang kết nối:', safe);
if (/[<>]/.test(uri)) { console.error('✗ Chuỗi kết nối vẫn còn <user>/<password> — hãy thay bằng giá trị thật (bỏ cả dấu < >).'); process.exit(1); }
const opts = { dbName: process.env.MONGODB_DB || 'trustmart', serverSelectionTimeoutMS: 12000 };
try {
  try { await mongoose.connect(uri, opts); } catch (e) {
    if (!/querySrv/i.test(String(e.message))) throw e;
    console.log('! DNS của máy từ chối tra cứu SRV; thử lại bằng DNS công cộng (1.1.1.1 / 8.8.8.8)…');
    dns.setServers(['1.1.1.1', '8.8.8.8']); await mongoose.disconnect().catch(() => {});
    await mongoose.connect(uri, opts);
  }
  const col = await mongoose.connection.db.listCollections().toArray();
  const products = col.some((c) => c.name === 'products') ? await mongoose.connection.db.collection('products').countDocuments() : 0;
  console.log(`✓ Kết nối thành công. Database "${mongoose.connection.name}": ${col.length} collection, ${products} sản phẩm.`);
  console.log(products ? '  Dữ liệu mẫu đã có.' : '  Database còn trống → chạy:  npm run seed');
  await mongoose.disconnect();
} catch (e) {
  const m = String(e.message);
  console.error('✗ Không kết nối được:', m.split('\n')[0]);
  if (/auth/i.test(m)) console.error('  → Sai tên hoặc mật khẩu database user (không phải mật khẩu tài khoản Atlas). Mật khẩu có ký tự đặc biệt cần mã hoá URL (@ → %40).');
  else if (/ENOTFOUND|querySrv/i.test(m)) console.error('  → Sai tên cluster trong chuỗi kết nối, hoặc máy không có mạng.');
  else if (/timed out|selection|ECONNREFUSED|whitelist|IP/i.test(m)) console.error('  → Thường là chưa cho phép IP: vào Atlas → Network Access → Add IP Address → 0.0.0.0/0 (Allow access from anywhere).');
  process.exit(1);
}
