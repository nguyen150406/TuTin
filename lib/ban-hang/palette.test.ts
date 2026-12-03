import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { channelColor } from "@/components/ban-hang/ui";
import { MOMO_VAY_NHANH } from "./funding";

// Kênh người bán dùng chung bảng màu "Xanh tin cậy" với trang người mua (DESIGN.md), không còn màu TrustMart,
// không dùng màu thương hiệu MoMo (luật cuộc thi). Bảng màu video quảng cáo là tính năng chọn kiểu nên được giữ.
const ROOT = join(__dirname, "..", "..");
const BANNED = ["#0b74c4", "#7a4fa3", "#123a6b", "#005a9c", "#1b365d", "#60c1e5", "#a50064", "#047857"];
const VIDEO_THEMES = /^\s*(cam_nang_dong|den_sang_trong|hong_tuoi|xanh_la_tu_nhien):/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

function tmBlock(): string {
  const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
  const i = css.indexOf("Kênh người bán (/ban-hang)");
  return i < 0 ? "" : css.slice(i);
}

describe("bảng màu Kênh người bán", () => {
  it("không còn mã màu TrustMart / MoMo trong component và lớp .tm", () => {
    const hits: string[] = [];
    for (const f of [...files(join(ROOT, "components/ban-hang")), ...files(join(ROOT, "app/ban-hang"))]) {
      readFileSync(f, "utf8").split("\n").forEach((line, n) => {
        if (VIDEO_THEMES.test(line)) return;
        for (const c of BANNED) if (line.toLowerCase().includes(c)) hits.push(`${f.slice(ROOT.length + 1)}:${n + 1} ${c}`);
      });
    }
    for (const c of BANNED) if (tmBlock().toLowerCase().includes(c)) hits.push(`app/globals.css (.tm) ${c}`);
    expect(hits).toEqual([]);
  });

  it("dùng chữ Plus Jakarta Sans như trang mua", () => {
    expect(tmBlock()).not.toContain("--font-bvp");
    expect(readFileSync(join(ROOT, "app/ban-hang/layout.tsx"), "utf8")).not.toContain("Be_Vietnam_Pro");
  });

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
