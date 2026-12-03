import { describe, expect, it } from "vitest";
import { z } from "zod";
import { BhError } from "./auth";
import { parseBody } from "./http";
import { FileInput } from "./importer";

// Lỗi đầu vào hiện thẳng cho người bán (ô đỏ dưới form) → phải là tiếng Việt, không phải câu mặc định tiếng Anh của Zod.

const req = (body: unknown) => new Request("http://x/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const fail = async (body: unknown, schema: z.ZodType) => {
  try {
    await parseBody(req(body), schema);
  } catch (e) {
    expect(e).toBeInstanceOf(BhError);
    return (e as BhError).message;
  }
  throw new Error("không lỗi");
};

describe("parseBody: lỗi đầu vào bằng tiếng Việt", () => {
  it("file rỗng (0 byte) → báo file không có dữ liệu", async () => {
    const msg = await fail({ channel: "shopee", kind: "don_hang", file: { name: "a.csv", content: "", encoding: "text" } }, FileInput);
    expect(msg).toMatch(/File (rỗng|không có dữ liệu)/);
  });

  it("thân yêu cầu hỏng hoặc thiếu trường không có câu riêng → câu chung tiếng Việt, không lộ câu tiếng Anh", async () => {
    const schema = z.object({ a: z.string().min(1), n: z.number().min(0) });
    for (const body of ["not json", { a: "", n: 1 }, { a: "x", n: -1 }, {}]) {
      const msg = await fail(body, schema);
      expect(msg).not.toMatch(/Invalid|Too small|expected|received/i);
      expect(msg).toMatch(/chưa hợp lệ/);
    }
  });

  it("câu báo lỗi riêng của schema vẫn được giữ", async () => {
    expect(await fail({ e: "x" }, z.object({ e: z.email("Email chưa đúng") }))).toBe("Email chưa đúng");
  });
});
