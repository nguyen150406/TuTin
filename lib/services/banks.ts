import { TtlCache } from "@/lib/tools/cache";

// Danh bạ ngân hàng (Data Strategy mục 5.2, bảng bank_directory): GET https://api.vietqr.io/v2/banks [S4].
// API công khai, không cần khóa. Đọc khi cần, giữ 24 giờ; lỗi mạng → dùng bản chụp dưới đây (ghi rõ nguồn = snapshot).

export type Bank = { bin: string; code: string; name: string; short_name: string; lookup_supported?: boolean };

/** Bản chụp các ngân hàng phổ biến (mã BIN NAPAS). Chỉ dùng khi không gọi được VietQR Banks API. */
export const BANK_SNAPSHOT: Bank[] = [
  { bin: "970436", code: "VCB", short_name: "Vietcombank", name: "Ngân hàng TMCP Ngoại Thương Việt Nam" },
  { bin: "970415", code: "ICB", short_name: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam" },
  { bin: "970418", code: "BIDV", short_name: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam" },
  { bin: "970405", code: "VBA", short_name: "Agribank", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam" },
  { bin: "970422", code: "MB", short_name: "MBBank", name: "Ngân hàng TMCP Quân đội" },
  { bin: "970407", code: "TCB", short_name: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam" },
  { bin: "970416", code: "ACB", short_name: "ACB", name: "Ngân hàng TMCP Á Châu" },
  { bin: "970432", code: "VPB", short_name: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng" },
  { bin: "970423", code: "TPB", short_name: "TPBank", name: "Ngân hàng TMCP Tiên Phong" },
  { bin: "970403", code: "STB", short_name: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín" },
  { bin: "970437", code: "HDB", short_name: "HDBank", name: "Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh" },
  { bin: "970441", code: "VIB", short_name: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam" },
  { bin: "970443", code: "SHB", short_name: "SHB", name: "Ngân hàng TMCP Sài Gòn - Hà Nội" },
  { bin: "970431", code: "EIB", short_name: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam" },
  { bin: "970426", code: "MSB", short_name: "MSB", name: "Ngân hàng TMCP Hàng Hải Việt Nam" },
  { bin: "970448", code: "OCB", short_name: "OCB", name: "Ngân hàng TMCP Phương Đông" },
  { bin: "970429", code: "SCB", short_name: "SCB", name: "Ngân hàng TMCP Sài Gòn" },
  { bin: "970449", code: "LPB", short_name: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam" },
  { bin: "970440", code: "SEAB", short_name: "SeABank", name: "Ngân hàng TMCP Đông Nam Á" },
  { bin: "970425", code: "ABB", short_name: "ABBANK", name: "Ngân hàng TMCP An Bình" },
  { bin: "970427", code: "VAB", short_name: "VietABank", name: "Ngân hàng TMCP Việt Á" },
  { bin: "970428", code: "NAB", short_name: "NamABank", name: "Ngân hàng TMCP Nam Á" },
  { bin: "970430", code: "PGB", short_name: "PGBank", name: "Ngân hàng TMCP Thịnh vượng và Phát triển" },
  { bin: "970433", code: "VIETBANK", short_name: "VietBank", name: "Ngân hàng TMCP Việt Nam Thương Tín" },
  { bin: "970438", code: "BVB", short_name: "BaoVietBank", name: "Ngân hàng TMCP Bảo Việt" },
  { bin: "970452", code: "KLB", short_name: "KienLongBank", name: "Ngân hàng TMCP Kiên Long" },
  { bin: "970409", code: "BAB", short_name: "BacABank", name: "Ngân hàng TMCP Bắc Á" },
  { bin: "970412", code: "PVCB", short_name: "PVcomBank", name: "Ngân hàng TMCP Đại Chúng Việt Nam" },
  { bin: "970419", code: "NCB", short_name: "NCB", name: "Ngân hàng TMCP Quốc Dân" },
  { bin: "970454", code: "VCCB", short_name: "BVBank", name: "Ngân hàng TMCP Bản Việt" },
  { bin: "970400", code: "SGICB", short_name: "SaigonBank", name: "Ngân hàng TMCP Sài Gòn Công Thương" },
  { bin: "970424", code: "SHBVN", short_name: "ShinhanBank", name: "Ngân hàng TNHH MTV Shinhan Việt Nam" },
  { bin: "970458", code: "UOB", short_name: "UnitedOverseas", name: "Ngân hàng United Overseas - Việt Nam" },
  { bin: "970457", code: "WVN", short_name: "Woori", name: "Ngân hàng TNHH MTV Woori Việt Nam" },
];

const cache = new TtlCache<Bank[]>(24 * 3600_000, 2);

type ApiBank = { bin?: string | number; code?: string; name?: string; shortName?: string; short_name?: string; lookupSupported?: number | boolean };

export type BankDirectory = { banks: Bank[]; source: "vietqr_api" | "snapshot" };

/** Danh bạ ngân hàng: VietQR Banks API (giữ 24h), lỗi thì bản chụp. Không bao giờ ném lỗi. */
export async function bankDirectory(fetchImpl: typeof fetch = fetch): Promise<BankDirectory> {
  try {
    const banks = await cache.wrap("banks", async () => {
      const res = await fetchImpl("https://api.vietqr.io/v2/banks", { signal: AbortSignal.timeout(5_000), headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`VietQR banks HTTP ${res.status}`);
      const body = (await res.json()) as { data?: ApiBank[] };
      const list = (body.data ?? [])
        .map((b): Bank | undefined => {
          const bin = String(b.bin ?? "");
          if (!/^\d{6}$/.test(bin) || !b.name) return undefined;
          return {
            bin,
            code: b.code ?? "",
            name: b.name,
            short_name: b.shortName ?? b.short_name ?? b.code ?? b.name,
            lookup_supported: b.lookupSupported === undefined ? undefined : Boolean(b.lookupSupported),
          };
        })
        .filter((b): b is Bank => Boolean(b));
      if (list.length < 10) throw new Error("VietQR banks: danh sách quá ngắn");
      return list;
    });
    return { banks, source: "vietqr_api" };
  } catch {
    return { banks: BANK_SNAPSHOT, source: "snapshot" };
  }
}

export async function findBankByBin(bin: string, fetchImpl?: typeof fetch): Promise<{ bank?: Bank; source: BankDirectory["source"] }> {
  const dir = await bankDirectory(fetchImpl);
  return { bank: dir.banks.find((b) => b.bin === bin), source: dir.source };
}

/** Tìm ngân hàng người dùng nhắc trong chữ ("Vietcombank", "VCB", "MB bank"…). */
export function findBankInText(text: string, banks: Bank[] = BANK_SNAPSHOT): Bank | undefined {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\d]+/gu, " ")} `;
  return banks.find((b) => {
    const keys = [b.short_name, b.code].filter((k) => k && k.length >= 2).map((k) => k.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim());
    return keys.some((k) => t.includes(` ${k} `) || (k.endsWith("bank") && t.includes(` ${k.replace(/bank$/, "")} bank `)));
  });
}
