import { describe, expect, it } from "vitest";
import { budgetState, budgetTips, fitText, priceFit, spendingOf, trimPurchases, vnMonth, type Purchase } from "./budget";

const buy = (id: string, price_vnd: number, at: string, name = `Món ${id}`): Purchase => ({ id, name, price_vnd, at });
// 15/12/2026 10:00 giờ Việt Nam.
const NOW = new Date("2026-12-15T03:00:00.000Z");

describe("vnMonth", () => {
  it("tính tháng theo giờ Việt Nam (UTC+7)", () => {
    expect(vnMonth("2026-11-30T18:00:00.000Z")).toBe("2026-12");
    expect(vnMonth("2026-11-30T16:59:00.000Z")).toBe("2026-11");
  });
});

describe("spendingOf", () => {
  it("chỉ cộng khoản trong tháng, mới nhất trước", () => {
    const s = spendingOf([buy("a", 300_000, "2026-12-02T03:00:00.000Z"), buy("b", 200_000, "2026-11-28T03:00:00.000Z"), buy("c", 150_000, "2026-12-10T03:00:00.000Z")], "2026-12");
    expect(s.total).toBe(450_000);
    expect(s.items.map((i) => i.id)).toEqual(["c", "a"]);
  });
});

describe("budgetState", () => {
  const s = spendingOf([buy("a", 600_000, "2026-12-02T03:00:00.000Z"), buy("b", 300_000, "2026-12-10T03:00:00.000Z")], "2026-12");

  it("chưa đặt hạn mức: level none, không có số còn lại", () => {
    const st = budgetState(undefined, s, NOW);
    expect(st.level).toBe("none");
    expect(st.remaining).toBeUndefined();
    expect(st.spent).toBe(900_000);
  });

  it("có hạn mức: còn lại, %, mỗi ngày còn chi được, dự đoán", () => {
    const st = budgetState({ monthly: 2_000_000 }, s, NOW);
    expect(st).toMatchObject({ limit: 2_000_000, remaining: 1_100_000, pct: 45, level: "ok", daysLeft: 17 });
    expect(st.perDay).toBe(64_000); // 1.100.000 / 17 ngày, làm tròn xuống nghìn
    expect(st.projected).toBe(Math.round((900_000 / 15) * 31));
  });

  it("tới ngưỡng nhắc → warn; vượt → over", () => {
    expect(budgetState({ monthly: 1_000_000 }, s, NOW).level).toBe("warn");
    expect(budgetState({ monthly: 800_000 }, s, NOW).level).toBe("over");
    expect(budgetState({ monthly: 1_000_000, warn_pct: 95 }, s, NOW).level).toBe("ok");
  });

  it("vượt chút ít (100,4% làm tròn thành 100%) vẫn là vượt, không nói \"còn -4.000 đ\"", () => {
    const s2 = spendingOf([buy("a", 1_004_000, "2026-12-02T03:00:00.000Z")], "2026-12");
    const st = budgetState({ monthly: 1_000_000 }, s2, NOW);
    expect(st.level).toBe("over");
    expect(budgetTips(st, s2)[0]).toBe("Đã vượt ngân sách 4.000 đ.");
    expect(budgetTips(st, s2).join(" ")).not.toContain("-");
  });
});

describe("priceFit + fitText", () => {
  const list = [buy("a", 750_000, "2026-12-02T03:00:00.000Z")];

  it("chưa đặt ngân sách: level none, câu mời đặt", () => {
    const f = priceFit(undefined, list, 297_000, NOW);
    expect(f.level).toBe("none");
    expect(fitText(f, 297_000)).toContain("Đặt ngân sách tháng");
  });

  it("vừa ngân sách: nói số còn lại trước và sau khi mua", () => {
    const f = priceFit({ monthly: 2_000_000 }, list, 297_000, NOW);
    expect(f).toMatchObject({ level: "ok", remaining: 1_250_000, after: 953_000 });
    expect(fitText(f, 297_000)).toBe("Tháng 12 còn 1.250.000 đ. Mua món này xong còn 953.000 đ.");
  });

  it("chạm ngưỡng nhắc → warn với % đã dùng", () => {
    const f = priceFit({ monthly: 1_200_000 }, list, 297_000, NOW);
    expect(f.level).toBe("warn");
    expect(fitText(f, 297_000)).toBe("Tháng 12 còn 450.000 đ. Mua món này xong là đã dùng 87% ngân sách tháng.");
  });

  it("vượt → over với số tiền vượt; đã hết từ trước thì nói đã hết", () => {
    const over = priceFit({ monthly: 1_000_000 }, list, 297_000, NOW);
    expect(over.level).toBe("over");
    expect(fitText(over, 297_000)).toBe("Tháng 12 còn 250.000 đ. Mua món này sẽ vượt ngân sách 47.000 đ.");
    const gone = priceFit({ monthly: 500_000 }, list, 297_000, NOW);
    expect(fitText(gone, 297_000)).toBe("Ngân sách tháng 12 đã vượt 250.000 đ. Mua thêm món này sẽ vượt 547.000 đ.");
  });
});

describe("budgetTips", () => {
  it("chưa đặt hạn mức → mời đặt; vượt → nói số vượt", () => {
    const s = spendingOf([buy("a", 900_000, "2026-12-02T03:00:00.000Z")], "2026-12");
    expect(budgetTips(budgetState(undefined, s, NOW), s).join(" ")).toContain("Đặt ngân sách tháng");
    expect(budgetTips(budgetState({ monthly: 800_000 }, s, NOW), s)[0]).toBe("Đã vượt ngân sách 100.000 đ.");
  });

  it("đầu tháng (dưới 7 ngày) không dự đoán cả tháng", () => {
    const early = new Date("2026-12-03T03:00:00.000Z");
    const s = spendingOf([buy("a", 500_000, "2026-12-01T03:00:00.000Z"), buy("b", 400_000, "2026-12-02T03:00:00.000Z")], "2026-12");
    expect(budgetTips(budgetState({ monthly: 2_000_000 }, s, early), s).join(" ")).not.toContain("cả tháng");
    const mid = spendingOf([buy("a", 500_000, "2026-12-03T03:00:00.000Z"), buy("b", 900_000, "2026-12-12T03:00:00.000Z")], "2026-12");
    expect(budgetTips(budgetState({ monthly: 2_000_000 }, mid, NOW), mid).join(" ")).toContain("cả tháng sẽ tiêu khoảng 2.890.000 đ");
  });
});

describe("trimPurchases", () => {
  it("bỏ khoản quá 13 tháng và giữ tối đa 300 khoản mới nhất", () => {
    const old = buy("old", 100_000, "2025-10-01T03:00:00.000Z");
    const many = Array.from({ length: 305 }, (_, i) => buy(`n${i}`, 10_000, new Date(NOW.getTime() - i * 3600_000).toISOString()));
    const out = trimPurchases([old, ...many], NOW);
    expect(out).toHaveLength(300);
    expect(out[0].id).toBe("n0");
    expect(out.some((p) => p.id === "old")).toBe(false);
  });
});

describe("parseMoney (ô nhập số tiền)", () => {
  it("hiểu 2.000.000 / 2tr / 2 triệu / 1tr5 / 500k / 500 nghìn", async () => {
    const { parseMoney } = await import("./budget");
    expect(parseMoney("2.000.000")).toBe(2_000_000);
    expect(parseMoney("2tr")).toBe(2_000_000);
    expect(parseMoney("2 triệu")).toBe(2_000_000);
    expect(parseMoney("1tr5")).toBe(1_500_000);
    expect(parseMoney("1,5 triệu")).toBe(1_500_000);
    expect(parseMoney("500k")).toBe(500_000);
    expect(parseMoney("500 nghìn")).toBe(500_000);
    expect(parseMoney("297000")).toBe(297_000);
    expect(parseMoney("abc")).toBeUndefined();
    expect(parseMoney("")).toBeUndefined();
  });

  it("\"1.200k\" là 1.200 nghìn (1,2 triệu), không phải 1.200 đ", async () => {
    const { parseMoney } = await import("./budget");
    expect(parseMoney("1.200k")).toBe(1_200_000);
    expect(parseMoney("1,200k")).toBe(1_200_000);
    expect(parseMoney("1.500 nghìn")).toBe(1_500_000);
    expect(parseMoney("1,5k")).toBe(1_500);
    expect(parseMoney("2.5k")).toBe(2_500);
    expect(parseMoney("1k5")).toBe(1_500);
  });

  it("cách viết hay gặp: 1tr25, 1tr250, 1 triệu rưỡi, ₫, cách nghìn bằng dấu cách", async () => {
    const { parseMoney } = await import("./budget");
    expect(parseMoney("1tr25")).toBe(1_250_000);
    expect(parseMoney("1tr250")).toBe(1_250_000);
    expect(parseMoney("2tr05")).toBe(2_050_000);
    expect(parseMoney("1 triệu rưỡi")).toBe(1_500_000);
    expect(parseMoney("1tr rưỡi")).toBe(1_500_000);
    expect(parseMoney("3.000.000₫")).toBe(3_000_000);
    expect(parseMoney("3.000.000 ₫")).toBe(3_000_000);
    expect(parseMoney("3 000 000")).toBe(3_000_000);
    expect(parseMoney("3 000 000 đ")).toBe(3_000_000);
    expect(parseMoney("2 triệu đồng")).toBe(2_000_000);
    expect(parseMoney("500 ngàn đ")).toBe(500_000);
    expect(parseMoney("3 TRIỆU")).toBe(3_000_000);
    expect(parseMoney("297,000 VND")).toBe(297_000);
  });

  it("số âm, số 0, số lẻ không đơn vị, quá lớn → không nhận (báo nhập lại, không vỡ khi lưu)", async () => {
    const { parseMoney } = await import("./budget");
    expect(parseMoney("-500k")).toBeUndefined();
    expect(parseMoney("0")).toBeUndefined();
    expect(parseMoney("0đ")).toBeUndefined();
    expect(parseMoney("1.5")).toBeUndefined();
    expect(parseMoney("1,5")).toBeUndefined();
    expect(parseMoney("5000tr")).toBeUndefined();
    expect(parseMoney("1.000.000.000.000")).toBeUndefined();
    expect(parseMoney("3tr abc")).toBeUndefined();
  });
});

describe("purchaseDayError (ô Ngày mua khi tự thêm khoản)", () => {
  it("trong 6 tháng gần đây (gồm tháng này), không sau hôm nay; bỏ trống = hôm nay", async () => {
    const { purchaseDayError } = await import("./budget");
    expect(purchaseDayError("2026-12-15", NOW)).toBeUndefined();
    expect(purchaseDayError("2026-07-01", NOW)).toBeUndefined();
    expect(purchaseDayError("", NOW)).toBeUndefined();
    expect(purchaseDayError("2026-12-16", NOW)).toBe("Ngày mua nên trong 6 tháng gần đây và không sau hôm nay.");
    expect(purchaseDayError("2026-06-30", NOW)).toBe("Ngày mua nên trong 6 tháng gần đây và không sau hôm nay.");
    expect(purchaseDayError("0001-01-01", NOW)).toBeDefined();
  });
});
