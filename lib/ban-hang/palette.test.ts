import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { channelColor } from "@/components/ban-hang/ui";
import { MOMO_VAY_NHANH } from "./funding";

// Kênh người bán giữ giao diện TrustMart (bảng màu, chữ Be Vietnam Pro) – khác trang người mua là có chủ ý.
// Chỉ kiểm phần luật cuộc thi: không dùng màu thương hiệu MoMo, không gọi gói vay là "Vay Nhanh MoMo".
const ROOT = join(__dirname, "..", "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("màu thương hiệu MoMo", () => {
  it("kênh MoMo không dùng màu thương hiệu MoMo", () => {
    expect(channelColor("momo").toLowerCase()).not.toBe("#a50064");
  });
});

describe("tên gói vay (quyết định 03/12: bỏ chữ MoMo khỏi phần vay)", () => {
  it("gói vay tên là Vay vốn nhanh", () => {
    expect(MOMO_VAY_NHANH.name).toBe("Vay vốn nhanh");
  });
  it("giao diện người bán không còn chữ Vay Nhanh MoMo", () => {
    const hits = files(join(ROOT, "components/ban-hang")).filter((f) => /Vay Nhanh/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
