import { describe, expect, it, vi } from "vitest";
import { lookupBeneficiary, lookupScamIndicator, namesMatch } from "./account-lookup";
import { BANK_SNAPSHOT, bankDirectory, findBankInText } from "./banks";
import { isD30Denied, matchPatterns, retrievePolicies, SCAM_PATTERNS } from "./knowledge";
import { parseMoney } from "./money";
import { hasPii, luhn, maskAccount, scanPii } from "./pii";
import { searchPublicEvidence } from "./search-gateway";
import { checkUrl, extractUrls, heuristics } from "./url-check";
import { buildVietQr, crc16, decodeQrPayload } from "./vietqr";

describe("PII masking", () => {
  it("che toàn bộ tài khoản ngắn và giữ đuôi khi có đủ chữ số", () => {
    expect(maskAccount("12")).toBe("••••");
    expect(maskAccount("0034")).toBe("••••");
    expect(maskAccount("001234")).toBe("•••• 1234");
  });

  it("che OTP, SĐT, STK, email; giữ số tiền", () => {
    const s = scanPii("Mã OTP của bạn là 123456. Gọi 0912 345 678, STK 0123456789 Vietcombank, mail a.b@gmail.com, chuyển 1.500.000đ");
    expect(s.masked).not.toMatch(/123456(?!\d)|0912|0123456789|a\.b@gmail/);
    expect(s.masked).toContain("[mã OTP đã che]");
    expect(s.masked).toContain("[SĐT •••678]");
    expect(s.masked).toContain("[STK •••• 6789]");
    expect(s.masked).toContain("1.500.000đ");
    expect(s.counts).toMatchObject({ otp: 1, phone: 1, account: 1, email: 1 });
    // Giá trị thô giữ trong bộ nhớ cho service xác định, giữ số 0 đầu.
    expect(s.entities.find((e) => e.type === "account")?.raw).toBe("0123456789");
  });

  it("STK viết theo nhóm có nhóm cuối ngắn hoặc dùng dấu chấm vẫn che hết, đuôi hiển thị đúng; số tiền giữ nguyên", () => {
    const a = scanPii("STK: 1903 5555 6666 77 Techcombank");
    expect(a.masked).toBe("STK: [STK •••• 6677] Techcombank");
    expect(a.entities[0].raw.replace(/\D/g, "")).toBe("19035555666677");
    expect(scanPii("số tk 0011 2233 44 VCB").masked).toBe("số tk [STK •••• 3344] VCB");
    const d = scanPii("STK 0123.456.789 Vietcombank, chuyển 1.250.000đ hoặc 350.000.000");
    expect(d.masked).toBe("STK [STK •••• 6789] Vietcombank, chuyển 1.250.000đ hoặc 350.000.000");
    expect(d.entities[0].raw.replace(/\D/g, "")).toBe("0123456789");
    expect(scanPii("Gọi (+84) 912345678 nhé").masked).toBe("Gọi [SĐT •••678] nhé");
    expect(scanPii("ngày 03.12.2026, mã đơn 2412039, size 42").entities).toHaveLength(0);
  });

  it("số thẻ chỉ che khi qua Luhn; mật khẩu, CVV, CCCD", () => {
    expect(luhn("4111 1111 1111 1111")).toBe(true);
    const s = scanPii("thẻ 4111 1111 1111 1111 cvv 123, mật khẩu: abc@123, CCCD 001234567890");
    expect(s.masked).toContain("[số thẻ •••• 1111]");
    expect(s.masked).toContain("[CVV đã che]");
    expect(s.masked).toContain("[mật khẩu đã che]");
    expect(s.masked).toContain("[số CCCD đã che]");
  });

  it("không che mã sản phẩm trong link, bỏ query (có thể chứa token)", () => {
    const s = scanPii("xem https://tiki.vn/p279323604.html?spid=123456789&token=abc nhé");
    expect(s.masked).toContain("https://tiki.vn/p279323604.html?…");
    expect(s.masked).not.toContain("token=abc");
    expect(s.entities).toHaveLength(0);
  });

  it("hasPii dùng cho search gateway", () => {
    expect(hasPii("cảnh báo giả mạo shipper")).toBe(false);
    expect(hasPii("stk 1903 4567 8901 ngân hàng")).toBe(true);
  });
});

describe("money", () => {
  it("đọc số tiền tiếng Việt", () => {
    expect(parseMoney("cọc 500k, còn 1tr5 và 2.500.000đ, 3 triệu").map((m) => m.vnd)).toEqual([500_000, 1_500_000, 2_500_000, 3_000_000]);
    expect(parseMoney("giảm 30% nhé")).toEqual([]);
  });

  it("số tiền không ghi đơn vị và kiểu \"1tr250\"", () => {
    expect(parseMoney("Bạn chuyển 1.250.000 tiền hàng nhé").map((m) => m.vnd)).toEqual([1_250_000]);
    expect(parseMoney("tổng 350,000 nha").map((m) => m.vnd)).toEqual([350_000]);
    expect(parseMoney("1tr250, 1tr25, 2tr5, 1tr05").map((m) => m.vnd)).toEqual([1_250_000, 1_250_000, 2_500_000, 1_050_000]);
    // Không phải tiền: số lẻ không nhóm, ngày, phần trăm, mã.
    expect(parseMoney("mã đơn 2412039, ngày 03.12.2026, giảm 10%, size 42")).toEqual([]);
  });
});

describe("VietQR", () => {
  const payload = buildVietQr({ bin: "970436", account: "0011223344", amount: 500000, purpose: "COC DON 12", name: "NGUYEN VAN A" });

  it("giải mã payload hợp lệ, giữ số 0 đầu, kiểm CRC", () => {
    const q = decodeQrPayload(payload);
    expect(q.kind).toBe("vietqr");
    if (q.kind !== "vietqr") return;
    expect(q).toMatchObject({ crc_ok: true, dynamic: true, bin: "970436", account: "0011223344", amount_vnd: 500000, name: "NGUYEN VAN A", purpose: "COC DON 12" });
  });

  it("phát hiện mã bị sửa (CRC sai)", () => {
    const tampered = payload.replace("0011223344", "0011223399");
    const q = decodeQrPayload(tampered);
    expect(q.kind === "vietqr" && q.crc_ok).toBe(false);
  });

  it("CRC-16/CCITT-FALSE chuẩn", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("QR là link / chữ thường", () => {
    expect(decodeQrPayload("https://shopee-hoantien.xyz/a").kind).toBe("url");
    expect(decodeQrPayload("hello").kind).toBe("text");
  });

  it("mã QR thanh toán bị cắt / hỏng không bị coi là mã chỉ chứa chữ", () => {
    const broken = payload.slice(0, 40);
    const q = decodeQrPayload(broken);
    expect(q.kind).toBe("emv_other");
    expect(q.kind === "emv_other" && q.note).toMatch(/hỏng|không đọc đủ/);
  });

  it("QR chứa link không có https:// vẫn là link; số có dấu chấm không phải link", () => {
    expect(decodeQrPayload("shopee-hoantien.xyz/nhan-tien")).toEqual({ kind: "url", url: "https://shopee-hoantien.xyz/nhan-tien" });
    expect(decodeQrPayload("www.vietcombank.com.vn")).toEqual({ kind: "url", url: "https://www.vietcombank.com.vn" });
    expect(decodeQrPayload("1.250.000").kind).toBe("text");
    expect(decodeQrPayload("Chuyển khoản tại quầy").kind).toBe("text");
  });
});

describe("danh bạ ngân hàng", () => {
  it("API lỗi → bản chụp", async () => {
    const dir = await bankDirectory((async () => new Response("x", { status: 500 })) as unknown as typeof fetch);
    expect(dir.source).toBe("snapshot");
    expect(dir.banks.find((b) => b.bin === "970436")?.short_name).toBe("Vietcombank");
  });
  it("tìm ngân hàng trong chữ", () => {
    expect(findBankInText("stk ... ngân hàng Vietcombank nhé", BANK_SNAPSHOT)?.bin).toBe("970436");
    expect(findBankInText("chuyển qua MB bank", BANK_SNAPSHOT)?.bin).toBe("970422");
  });
});

describe("tra cứu người nhận + chỉ báo", () => {
  it("tắt mặc định → NOT_AUTHORIZED, không gọi mạng", async () => {
    const f = vi.fn();
    const r = await lookupBeneficiary({ bin: "970436", account: "0011223344" }, { enabled: false, fetchImpl: f as unknown as typeof fetch });
    expect(r.status).toBe("NOT_AUTHORIZED");
    expect(f).not.toHaveBeenCalled();
  });
  it("bật + có token: so tên local, không trả tên ra ngoài", async () => {
    const f = (async () => Response.json({ data: { accountName: "NGUYEN VAN A" } })) as unknown as typeof fetch;
    const r = await lookupBeneficiary({ bin: "970436", account: "0011223344", expectedName: "Nguyễn Văn B" }, { enabled: true, accessToken: "t", fetchImpl: f });
    expect(r).toMatchObject({ status: "LOOKUP_OK", name_match: "false" });
    expect(JSON.stringify(r)).not.toContain("NGUYEN");
  });
  it("timeout / 5xx → SOURCE_UNAVAILABLE (không bao giờ thành an toàn)", async () => {
    const f = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    expect((await lookupBeneficiary({ bin: "970436", account: "0011223344" }, { enabled: true, accessToken: "t", fetchImpl: f })).status).toBe("SOURCE_UNAVAILABLE");
  });
  it("so tên bỏ dấu", () => {
    expect(namesMatch("Nguyễn Văn A", "NGUYEN VAN A")).toBe(true);
    expect(namesMatch("Nguyễn Văn A", "TRAN THI B")).toBe(false);
  });
  it("chưa có nguồn cảnh báo → NOT_AUTHORIZED", async () => {
    expect((await lookupScamIndicator({ type: "account", fingerprint: "x" }, { enabled: false })).status).toBe("NOT_AUTHORIZED");
  });
});

describe("URL check", () => {
  it("tên miền giả thương hiệu, không mở link", async () => {
    const h = heuristics("https://shopee-hoantien.xyz/login?token=abc");
    expect(h?.signals.map((s) => s.code)).toEqual(expect.arrayContaining(["lookalike_domain", "risky_tld"]));
    expect(h?.sanitized).toBe("https://shopee-hoantien.xyz/login");
  });
  it("tên miền chính thức không bị gắn cờ", async () => {
    const c = await checkUrl("https://shopee.vn/abc", { provider: "disabled" });
    expect(c?.signals).toEqual([]);
    expect(c?.official).toBeDefined();
  });
  it("ShopeeFood / ShopeePay là tên miền thật của Shopee, không bị coi là giả", () => {
    for (const u of ["https://shopeefood.vn/ho-chi-minh/quan-a", "https://shopeepay.vn/uu-dai", "https://help.shopeepay.vn/"]) {
      expect(heuristics(u)?.signals.map((s) => s.code), u).not.toContain("lookalike_domain");
    }
    expect(heuristics("https://shopeefood-hoantien.com/x")?.signals.map((s) => s.code)).toContain("lookalike_domain");
  });
  it("Safe Browsing chỉ nhận URL đã bỏ query", async () => {
    let body = "";
    const f = (async (_u: string, init: RequestInit) => {
      body = String(init.body);
      return Response.json({ matches: [{ threatType: "SOCIAL_ENGINEERING" }] });
    }) as unknown as typeof fetch;
    const c = await checkUrl("https://evil.example/x?otp=1", { provider: "safe_browsing", apiKey: "k", fetchImpl: f });
    expect(c?.reputation).toBe("MATCH_FOUND");
    expect(body).not.toContain("otp=1");
  });
  it("lấy URL trong chữ", () => {
    expect(extractUrls("vào shopee-hoantien.xyz/abc để nhận tiền.")).toEqual(["https://shopee-hoantien.xyz/abc"]);
  });
});

describe("search gateway (D30 + PII + ngân sách)", () => {
  const hit = (url: string) => ({ title: "t", url, snippet: "s", domain: new URL(url).hostname.replace(/^www\./, "") });
  it("chặn truy vấn có PII, không gọi Tavily", async () => {
    const search = vi.fn();
    const r = await searchPublicEvidence("stk 0123456789 lừa đảo", "scam_warning", { maxCredits: 6, used: 0 }, { search });
    expect(r.status).toBe("blocked_pii");
    expect(search).not.toHaveBeenCalled();
  });
  it("chỉ tìm trong allowlist, lọc lại D30, tính ngân sách", async () => {
    const search = vi.fn(async () => [hit("https://bocongan.gov.vn/canh-bao"), hit("https://shopee.vn/x"), hit("https://random.com/y")]);
    const budget = { maxCredits: 4, used: 0 };
    const r = await searchPublicEvidence("cảnh báo giả mạo shipper", "scam_warning", budget, { search });
    expect(r.hits.map((h) => h.url)).toEqual(["https://bocongan.gov.vn/canh-bao"]);
    const domains = (search.mock.calls[0] as unknown as [string, { domains: string[] }])[1].domains;
    expect(domains).toContain("bocongan.gov.vn");
    expect(domains).not.toContain("shopee.vn");
    await searchPublicEvidence("cảnh báo 2", "scam_warning", budget, { search });
    expect((await searchPublicEvidence("cảnh báo 3", "scam_warning", budget, { search })).status).toBe("budget_exhausted");
  });
  it("D30 gồm subdomain", () => {
    expect(isD30Denied("https://vn.shp.ee/abc")).toBe(true);
    expect(isD30Denied("https://help.shopee.vn/")).toBe(true);
    expect(isD30Denied("https://tiki.vn/")).toBe(false);
  });
});

describe("knowledge base", () => {
  it("có 20 kịch bản, đều đang draft (chưa có nguồn kiểm duyệt)", () => {
    expect(SCAM_PATTERNS.length).toBeGreaterThanOrEqual(20);
    expect(SCAM_PATTERNS.every((p) => p.review_status === "draft" && p.source === null)).toBe(true);
  });
  it("ưu tiên kịch bản cụ thể hơn", () => {
    const p = matchPatterns(["off_platform_transfer", "deposit_request"]);
    expect(p[0].pattern_id).toBe("SC_OFF_PLATFORM_DEPOSIT");
    expect(p.some((x) => x.pattern_id === "SC_OFF_PLATFORM")).toBe(false);
  });
  it("chính sách theo sàn + luật chung; không có số ngày khi chưa kiểm duyệt", () => {
    const ps = retrievePolicies("shopee");
    expect(ps.map((p) => p.policy_id)).toEqual(["SHOPEE_RETURN_IN_APP", "VN_LAW_19_2023"]);
    expect(ps.every((p) => p.return_days === null)).toBe(true);
  });
});
