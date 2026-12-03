// Privacy Protection / PII Masking (TuTin_MVP_MultiAgent_Architecture.md mục 4.3, 11; Data Strategy mục 4.3, 14).
// Chạy bằng code TRƯỚC mọi bước khác: chữ gửi tới LLM, Tavily, log, DB đều là bản đã che.
// Bản thô chỉ sống trong bộ nhớ của lượt chạy, dùng cho service xác định (vd tra cứu ngân hàng có quyền).

export type PiiType = "otp" | "password" | "cvv" | "card" | "national_id" | "phone" | "email" | "account";

export type PiiEntity = {
  type: PiiType;
  /** Giá trị thô – KHÔNG được ghi log / gửi ra ngoài / lưu DB. */
  raw: string;
  masked: string;
};

export type PiiScan = {
  /** Chữ đã che, an toàn để gửi LLM / lưu. */
  masked: string;
  entities: PiiEntity[];
  counts: Partial<Record<PiiType, number>>;
};

export const PII_LABEL: Record<PiiType, string> = {
  otp: "mã OTP",
  password: "mật khẩu",
  cvv: "mã CVV",
  card: "số thẻ",
  national_id: "số CCCD/CMND",
  phone: "số điện thoại",
  email: "email",
  account: "số tài khoản",
};

const tail = (digits: string, n: number) => digits.slice(-n);
const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Kiểm Luhn cho số thẻ. */
export function luhn(num: string): boolean {
  const d = onlyDigits(num);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let x = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      x *= 2;
      if (x > 9) x -= 9;
    }
    sum += x;
  }
  return sum % 10 === 0;
}

/** Chỉ giữ 4 số cuối khi có thể che ít nhất một chữ số. */
export function maskAccount(acc: string): string {
  const digits = onlyDigits(acc);
  return digits.length > 4 ? `•••• ${tail(digits, 4)}` : "••••";
}

type Rule = { type: PiiType; re: RegExp; mask: (m: RegExpExecArray) => string | undefined; group?: number };

// Thứ tự quan trọng: mã OTP / mật khẩu / CVV (có từ khóa) trước, rồi thẻ, CCCD, điện thoại, cuối cùng chuỗi số dài (STK).
const RULES: Rule[] = [
  {
    type: "otp",
    // "mã OTP là 123456", "OTP: 1234", "mã xác nhận 556677", "ma xac thuc 1234"
    re: /((?:mã|ma)?\s*(?:otp|xác nhận|xac nhan|xác thực|xac thuc|kích hoạt|kich hoat)\s*(?:của bạn|cua ban)?\s*(?:là|la|:|=)?\s*)(\d{4,8})(?!\d)/giu,
    group: 2,
    mask: () => "[mã OTP đã che]",
  },
  {
    type: "password",
    re: /((?:mật khẩu|mat khau|password|pass|mk)\s*(?:là|la|:|=)\s*)(\S{3,64})/giu,
    group: 2,
    mask: () => "[mật khẩu đã che]",
  },
  {
    type: "cvv",
    re: /((?:cvv|cvc|cvv2)\s*(?:là|la|:|=)?\s*)(\d{3,4})(?!\d)/giu,
    group: 2,
    mask: () => "[CVV đã che]",
  },
  {
    type: "card",
    re: /(?<!\d)(\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,7})(?!\d)/g,
    mask: (m) => (luhn(m[1]) && onlyDigits(m[1]).length >= 15 && onlyDigits(m[1]).length <= 19 ? `[số thẻ •••• ${tail(onlyDigits(m[1]), 4)}]` : undefined),
  },
  {
    type: "national_id",
    re: /((?:cccd|cmnd|căn cước|can cuoc|chứng minh|chung minh)[^\d\n]{0,20})(\d{9}|\d{12})(?!\d)/giu,
    group: 2,
    mask: () => "[số CCCD đã che]",
  },
  {
    type: "phone",
    // Di động VN: 0[3|5|7|8|9]xxxxxxxx, +84 / 84 …; cho phép dấu cách / chấm giữa các nhóm.
    re: /(?<![\d.,])((?:\(\+?84\) ?|\+?84|0)[ .-]?[35789](?:[ .-]?\d){8})(?![.,]?\d)/g,
    mask: (m) => `[SĐT •••${tail(onlyDigits(m[1]), 3)}]`,
  },
  {
    type: "email",
    re: /([A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    mask: () => "[email đã che]",
  },
  {
    type: "account",
    // Chuỗi 6–19 chữ số liền (giữ số 0 đầu), hoặc nhóm cách bằng dấu cách / gạch / chấm; nhóm cuối có thể ngắn
    // ("1903 5555 6666 77"). Không bắt số tiền "1.500.000", "350.000.000".
    re: /(?<![\d.,])(\d{6,19}|\d{3,6}(?:[ .-]\d{3,6}){0,3}[ .-]\d{1,6})(?![\d.,]?\d)/g,
    mask: (m) => {
      const d = onlyDigits(m[1]);
      if (d.length < 8 || d.length > 19) return undefined;
      if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(m[1])) return undefined; // số tiền viết nhóm nghìn bằng dấu chấm
      return `[STK •••• ${tail(d, 4)}]`;
    },
  },
];

/** Link: giữ scheme + host + path (mã sản phẩm trong đường dẫn không phải PII), bỏ query / fragment (hay chứa token, mã xác thực). */
export function sanitizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}${u.pathname}${u.search || u.hash ? "?…" : ""}`;
  } catch {
    return raw.replace(/[?#].*$/, "?…");
  }
}

/** Phát hiện + che PII. Hàm thuần, không gọi mạng. */
export function scanPii(text: string): PiiScan {
  // Tạm cất link (đã bỏ query) để luật số không che nhầm mã sản phẩm trong đường dẫn.
  const urls: string[] = [];
  let masked = text.normalize("NFC").replace(/https?:\/\/[^\s<>"']+/gi, (u) => {
    urls.push(sanitizeUrl(u));
    return `\u0000${urls.length - 1}\u0000`;
  });
  const entities: PiiEntity[] = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    masked = masked.replace(rule.re, (...args) => {
      const m = args.slice(0, -2) as unknown as RegExpExecArray; // [full, ...groups]
      const full = m[0];
      const g = rule.group ?? 1;
      const raw = m[g];
      if (!raw || raw.includes("[")) return full;
      const replacement = rule.mask(m);
      if (!replacement) return full;
      entities.push({ type: rule.type, raw, masked: replacement });
      // Nhóm giá trị luôn nằm cuối chuỗi khớp: giữ phần từ khóa phía trước ("mã OTP là "), chỉ thay giá trị.
      return full.slice(0, full.length - raw.length) + replacement;
    });
  }
  masked = masked.replace(/\u0000(\d+)\u0000/g, (_, i) => urls[Number(i)] ?? "");
  const counts: PiiScan["counts"] = {};
  for (const e of entities) counts[e.type] = (counts[e.type] ?? 0) + 1;
  return { masked, entities, counts };
}

/** Che nhanh một chuỗi (log, truy vấn tìm kiếm). */
export const maskPii = (text: string) => scanPii(text).masked;

/** Chuỗi còn PII không (dùng ở search gateway: có thì KHÔNG gửi ra ngoài). */
export const hasPii = (text: string) => scanPii(text).entities.length > 0;

/** "2 số tài khoản, 1 mã OTP" cho dòng tiến trình. */
export function describeCounts(counts: PiiScan["counts"]): string {
  const parts = (Object.entries(counts) as [PiiType, number][]).map(([t, n]) => `${n} ${PII_LABEL[t]}`);
  return parts.join(", ");
}
