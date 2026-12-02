export const vnd = (n?: number | null) => (n == null ? '—' : `${Math.round(n).toLocaleString('vi-VN')}đ`);
export const dateVi = (d?: string | Date) => (d ? new Date(d).toLocaleDateString('vi-VN') : '—');
export const dateTimeVi = (d?: string | Date) => (d ? new Date(d).toLocaleString('vi-VN') : '—');
export const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
export const discountPct = (price: number, orig?: number) => (orig && orig > price ? Math.round((1 - price / orig) * 100) : 0);

export const BAND_META: Record<string, { label: string; tone: string; desc: string }> = {
  LOW: { label: 'Rủi ro thấp', tone: 'trust', desc: 'Chưa thấy tín hiệu đáng ngờ trong dữ liệu hiện có (không phải bảo đảm an toàn).' },
  MEDIUM: { label: 'Rủi ro trung bình', tone: 'warn', desc: 'Có một số tín hiệu cần kiểm tra thêm trước khi mua.' },
  HIGH: { label: 'Rủi ro cao', tone: 'danger', desc: 'Nhiều tín hiệu bất thường. Cân nhắc kỹ hoặc chọn người bán khác.' },
  CRITICAL: { label: 'Cảnh báo nghiêm trọng', tone: 'crit', desc: 'Có dấu hiệu nghiêm trọng về an toàn giao dịch. Không nên tiếp tục.' },
  INSUFFICIENT_EVIDENCE: { label: 'Chưa đủ bằng chứng', tone: 'ink', desc: 'Không đủ dữ liệu để kết luận. Đây không phải là kết luận "an toàn".' },
};
export const VERIFY_LABEL: Record<string, string> = { VERIFIED: 'Đã xác minh', PENDING: 'Chờ xác minh', UNVERIFIED: 'Chưa xác minh' };
export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  PENDING_PAYMENT: { label: 'Chờ thanh toán', tone: 'warn' }, PAID: { label: 'Đã thanh toán (mô phỏng)', tone: 'trust' }, PAYMENT_FAILED: { label: 'Thanh toán thất bại', tone: 'danger' },
  CANCELLED: { label: 'Đã hủy', tone: 'ink' }, COMPLETED: { label: 'Đã nhận hàng', tone: 'trust' }, REFUNDED: { label: 'Đã hoàn tiền', tone: 'info' },
};
export const SPEC_LABELS: Record<string, string> = {
  battery_hours: 'Thời lượng pin (giờ)', bluetooth_version: 'Bluetooth', compatibility: 'Tương thích', anc: 'Chống ồn chủ động', water_resistance: 'Kháng nước', driver_mm: 'Driver (mm)',
  room_area_m2: 'Diện tích phòng (m²)', cadr_m3h: 'CADR (m³/h)', filter: 'Bộ lọc', noise_db: 'Độ ồn (dB)', power_w: 'Công suất (W)', capacity_l: 'Dung tích (L)', screen_inch: 'Màn hình (inch)',
  ram_gb: 'RAM (GB)', storage_gb: 'Bộ nhớ (GB)', battery_mah: 'Pin (mAh)', camera_mp: 'Camera (MP)', os: 'Hệ điều hành', nfc: 'NFC', layout: 'Bố cục', switch: 'Switch', connection: 'Kết nối',
  hotswap: 'Hot-swap', backlight: 'Đèn nền', dpi_max: 'DPI tối đa', battery_days: 'Pin (ngày)', silent_click: 'Click êm', weight_g: 'Khối lượng (g)', capacity_mah: 'Dung lượng (mAh)', output_w: 'Công suất ra (W)',
  ports: 'Số cổng', material: 'Chất liệu', resolution: 'Độ phân giải', fps: 'FPS', mic: 'Micro', autofocus: 'Lấy nét tự động', spf: 'Chỉ số chống nắng', volume_ml: 'Dung tích (ml)', skin_type: 'Loại da',
};
export const specLabel = (k: string) => SPEC_LABELS[k] || k.replace(/_/g, ' ');
export const specValue = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Có' : 'Không') : String(v));

export function newIdempotencyKey() {
  return `ui-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}-${Date.now()}`;
}
