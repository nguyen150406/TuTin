import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { familyPost, OFFLINE_TEXT } from "./family-api";

const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("familyPost (trang Người thân)", () => {
  it("mất mạng → trả câu báo, không ném lỗi", async () => {
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await familyPost("/api/family/invite", {}, "Chưa gửi được lời mời.", offline)).toEqual({ ok: false, message: OFFLINE_TEXT });
  });
  it("máy chủ báo lỗi → dùng câu của máy chủ, không có thì câu dự phòng", async () => {
    expect(await familyPost("/x", {}, "Dự phòng", reply(409, { message: "Đã đủ 3 người thân" }))).toEqual({ ok: false, message: "Đã đủ 3 người thân" });
    expect(await familyPost("/x", {}, "Dự phòng", reply(500, "oops"))).toEqual({ ok: false, message: "Dự phòng" });
  });
  it("thành công → trả dữ liệu", async () => {
    expect(await familyPost("/x", {}, "Dự phòng", reply(200, { links: [] }))).toEqual({ ok: true, data: { links: [] } });
  });
  it("FamilyManager dùng familyPost cho mời và thu hồi (thu hồi lỗi phải báo, không im lặng)", () => {
    const src = readFileSync(new URL("../../components/family-manager.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/familyPost[^;]*\/api\/family\/invite/);
    expect(src).toMatch(/familyPost[^;]*\/api\/family\/revoke/);
    expect(src).not.toMatch(/\/api\/family\/revoke[^;]*\.catch\(\(\) => undefined\)/);
  });
});
