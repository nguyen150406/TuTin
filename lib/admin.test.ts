import { describe, expect, it } from "vitest";
import { adminAuthorized } from "./admin";

const basic = (s: string) => `Basic ${Buffer.from(s).toString("base64")}`;
const SECRET = "mot-mat-khau-du-dai-16";

describe("adminAuthorized (SAA-49)", () => {
  it("đúng mật khẩu, tên tùy ý", () => {
    expect(adminAuthorized(basic(`admin:${SECRET}`), SECRET)).toBe(true);
    expect(adminAuthorized(basic(`:${SECRET}`), SECRET)).toBe(true);
  });
  it("sai / thiếu / không cấu hình mật khẩu → từ chối", () => {
    expect(adminAuthorized(basic("admin:sai"), SECRET)).toBe(false);
    expect(adminAuthorized(basic(SECRET), SECRET)).toBe(false); // không có dấu ':'
    expect(adminAuthorized(undefined, SECRET)).toBe(false);
    expect(adminAuthorized("Bearer x", SECRET)).toBe(false);
    expect(adminAuthorized(basic(`a:${SECRET}`), undefined)).toBe(false);
  });
});
