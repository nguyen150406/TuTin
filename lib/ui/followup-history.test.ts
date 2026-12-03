import { describe, expect, it } from "vitest";
import { historyForServer, loadHistory, MAX_TURNS, saveHistory, type Turn } from "./followup-history";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const turn = (i: number): Turn => ({ q: `Câu ${i}?`, a: `Trả lời ${i}.`, sources: [{ title: "FPT Shop", url: "https://fptshop.com.vn/x" }] });

describe("lịch sử hỏi tiếp trên máy (F2)", () => {
  it("lưu theo id lượt kiểm, chỉ giữ 6 lượt cuối", () => {
    const s = memoryStorage();
    const kept = saveHistory("id-1", Array.from({ length: 8 }, (_, i) => turn(i)), s);
    expect(MAX_TURNS).toBe(6);
    expect(kept.map((t) => t.q)).toEqual(["Câu 2?", "Câu 3?", "Câu 4?", "Câu 5?", "Câu 6?", "Câu 7?"]);
    expect(loadHistory("id-1", s)).toEqual(kept);
    expect(loadHistory("id-2", s)).toEqual([]);
    expect(s.getItem("tutin.hoi.id-1")).toBeTruthy();
  });

  it("dữ liệu hỏng / sai mẫu / không có localStorage → rỗng, không ném lỗi", () => {
    const s = memoryStorage();
    s.setItem("tutin.hoi.x", "{hỏng");
    expect(loadHistory("x", s)).toEqual([]);
    s.setItem("tutin.hoi.y", JSON.stringify([{ q: 1 }, turn(1)]));
    expect(loadHistory("y", s)).toEqual([turn(1)]);
    expect(loadHistory("z", null)).toEqual([]);
    expect(() => saveHistory("z", [turn(1)], null)).not.toThrow();
  });

  it("gửi server chỉ câu hỏi + câu trả lời đã cắt độ dài, không gửi nguồn", () => {
    const long = { q: "x".repeat(400), a: "y".repeat(2000), sources: [] };
    expect(historyForServer([turn(1), long])).toEqual([
      { q: "Câu 1?", a: "Trả lời 1." },
      { q: "x".repeat(300), a: "y".repeat(1500) },
    ]);
  });
});
