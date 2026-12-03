import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

// Gọi /api/ban-hang/* từ giao diện người bán: phiên hết hạn giữa chừng, file quá lớn so với giới hạn máy chủ.

const setAccount = vi.fn();
vi.mock("@/lib/ui/account", () => ({ setAccount }));
const { api, ApiError, uploadTooBig } = await import("@/components/ban-hang/api");

const respond = (status: number, body: string, type = "application/json") => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status, headers: { "Content-Type": type } }));

afterEach(() => {
  vi.restoreAllMocks();
  setAccount.mockClear();
});

describe("api() của Kênh người bán", () => {
  it("phiên hết hạn (401 chưa đăng nhập) → về màn đăng nhập thay vì mỗi thẻ báo lỗi kèm nút Thử lại vô ích", async () => {
    respond(401, JSON.stringify({ code: "chua_dang_nhap", message: "Bạn cần đăng nhập tài khoản TuTin." }));
    await expect(api("/tong-quan")).rejects.toBeInstanceOf(ApiError);
    expect(setAccount).toHaveBeenCalledWith(null);
  });

  it("sai mật khẩu (401 khác) không đá người dùng ra", async () => {
    respond(401, JSON.stringify({ code: "sai_dang_nhap", message: "Email hoặc mật khẩu chưa đúng." }));
    await expect(api("/dang-nhap", { body: {} })).rejects.toThrow("Email hoặc mật khẩu chưa đúng.");
    expect(setAccount).not.toHaveBeenCalled();
  });

  it("máy chủ từ chối vì yêu cầu quá lớn (413, không phải JSON) → nói rõ file quá lớn, không nói 'không kết nối được'", async () => {
    respond(413, "Request Entity Too Large", "text/plain");
    const e = (await api("/nhap/xem-truoc", { body: { file: "x" } }).catch((x: unknown) => x)) as Error;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.message).toMatch(/quá lớn/);
    expect(e.message).not.toMatch(/kết nối/);
  });

  it("kiểm cỡ file trước khi gửi: Excel (gửi base64, to thêm 1/3) tối đa 3 MB, CSV 4 MB — vừa giới hạn ~4,5 MB của máy chủ", () => {
    expect(uploadTooBig({ name: "don.xlsx", size: 2_900_000 })).toBeNull();
    expect(uploadTooBig({ name: "don.xlsx", size: 3_500_000 })).toMatch(/lớn quá/);
    expect(uploadTooBig({ name: "don.CSV", size: 3_500_000 })).toBeNull();
    expect(uploadTooBig({ name: "don.csv", size: 4_500_000 })).toMatch(/lớn quá/);
    // Mọi chỗ tải file của Kênh người bán đều kiểm bằng hàm này (không còn giới hạn 5,5 / 6 / 10 MB vượt quá máy chủ).
    for (const f of ["import.tsx", "assistant.tsx", "stock-alloc-panel.tsx"]) expect(readFileSync(`components/ban-hang/${f}`, "utf8")).toContain("uploadTooBig(");
  });
});
