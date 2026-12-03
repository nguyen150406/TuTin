import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Hồ sơ / ngân sách đọc localStorage ngay khi dựng trang chủ, Hồ sơ, Ngân sách, Tài khoản. Trình duyệt chặn lưu trữ
// (iPhone "Chặn mọi cookie", Chrome chặn dữ liệu trang) thì chỉ đụng tới `window.localStorage` là ném SecurityError:
// trang phải vẫn mở được (coi như chưa có dữ liệu), bấm Lưu thì báo chưa lưu được chứ không vỡ.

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

function fakeWindow(storage: () => Storage) {
  const w = new EventTarget() as EventTarget & { localStorage: Storage };
  Object.defineProperty(w, "localStorage", { get: storage, configurable: true });
  vi.stubGlobal("window", w);
  Object.defineProperty(globalThis, "localStorage", { get: storage, configurable: true });
}

const blocked = () => {
  throw new DOMException("The operation is insecure.", "SecurityError");
};

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("lưu trữ trên máy bị trình duyệt chặn", () => {
  it("đọc hồ sơ / ngân sách / khoản đã mua / công tắc không ném lỗi, coi như chưa có", async () => {
    fakeWindow(blocked);
    const budget = await import("./budget");
    const profile = await import("./profile");
    expect(budget.readBudget()).toBeUndefined();
    expect(budget.readPurchases()).toEqual([]);
    expect(profile.readProfile()).toBeUndefined();
    expect(profile.readPersonalize()).toBe(true);
    expect(profile.profileForRequest("cần mua áo nam dưới 300k")).toBeUndefined();
  });

  it("bấm lưu / ghi / xóa: không ném lỗi, báo là chưa lưu được", async () => {
    fakeWindow(blocked);
    const budget = await import("./budget");
    const profile = await import("./profile");
    expect(budget.saveBudget({ monthly: 3_000_000 })).toBe(false);
    expect(budget.addPurchase({ name: "Nồi chiên", price_vnd: 990_000 })).toBeUndefined();
    expect(() => budget.removePurchase("x")).not.toThrow();
    expect(() => budget.clearBudgetData()).not.toThrow();
    expect(profile.saveProfile({ gender: "nam", height_cm: 170 })).toBe(false);
    expect(() => profile.setPersonalize(false)).not.toThrow();
    expect(() => profile.clearProfile()).not.toThrow();
  });

  it("đầy bộ nhớ (setItem ném QuotaExceededError): báo chưa lưu được, đọc vẫn được", async () => {
    const s = memoryStorage();
    s.setItem = () => {
      throw new DOMException("quota", "QuotaExceededError");
    };
    fakeWindow(() => s);
    const budget = await import("./budget");
    expect(budget.saveBudget({ monthly: 3_000_000 })).toBe(false);
    expect(budget.addPurchase({ name: "Nồi chiên", price_vnd: 990_000 })).toBeUndefined();
    expect(budget.readPurchases()).toEqual([]);
  });

  it("lưu trữ bình thường: lưu được và đọc lại đúng", async () => {
    const s = memoryStorage();
    fakeWindow(() => s);
    const budget = await import("./budget");
    const profile = await import("./profile");
    expect(budget.saveBudget({ monthly: 3_000_000, warn_pct: 80 })).toBe(true);
    expect(budget.readBudget()).toEqual({ monthly: 3_000_000, warn_pct: 80 });
    const item = budget.addPurchase({ name: "Nồi chiên", price_vnd: 990_000 });
    expect(item?.name).toBe("Nồi chiên");
    expect(budget.readPurchases().map((p) => p.id)).toEqual([item?.id]);
    expect(profile.saveProfile({ gender: "nu", foot_cm: 24.5 })).toBe(true);
    expect(profile.readProfile()).toEqual({ gender: "nu", foot_cm: 24.5 });
  });

  it("\"Tôi đã mua\" với link món quá dài / không hợp lệ: vẫn ghi tên + giá, bỏ link", async () => {
    const s = memoryStorage();
    fakeWindow(() => s);
    const budget = await import("./budget");
    const long = budget.addPurchase({ name: "Áo thun", price_vnd: 150_000, check_id: "c1", url: `https://shopee.vn/x?${"a".repeat(2100)}` });
    expect(long).toMatchObject({ name: "Áo thun", price_vnd: 150_000, check_id: "c1" });
    expect(long?.url).toBeUndefined();
    expect(budget.addPurchase({ name: "Nồi", price_vnd: 990_000, url: "tutin:anh-chup" })?.url).toBeUndefined();
    expect(budget.addPurchase({ name: "Tai nghe", price_vnd: 297_000, url: "https://tiki.vn/p/1" })?.url).toBe("https://tiki.vn/p/1");
    expect(budget.readPurchases()).toHaveLength(3);
  });

  it("\"Tôi đã mua\" bấm 2 lần (hoặc ở 2 tab) cho cùng lượt kiểm chỉ ghi một khoản", async () => {
    const s = memoryStorage();
    fakeWindow(() => s);
    const budget = await import("./budget");
    const a = budget.addPurchase({ name: "Tai nghe", price_vnd: 295_000, check_id: "c1" });
    const b = budget.addPurchase({ name: "Tai nghe", price_vnd: 295_000, check_id: "c1" });
    expect(b?.id).toBe(a?.id);
    expect(budget.readPurchases()).toHaveLength(1);
    // Tự thêm (không có lượt kiểm) thì món trùng tên vẫn ghi riêng.
    budget.addPurchase({ name: "Cà phê", price_vnd: 30_000 });
    budget.addPurchase({ name: "Cà phê", price_vnd: 30_000 });
    expect(budget.readPurchases()).toHaveLength(3);
  });

  it("dữ liệu hỏng (JSON sai, sai kiểu) → coi như chưa có, không vỡ", async () => {
    const s = memoryStorage();
    s.setItem("tutin:profile", "{bad json");
    s.setItem("tutin:ngan-sach", '{"monthly":"abc"}');
    s.setItem("tutin:da-mua", '{"x":1}');
    fakeWindow(() => s);
    const budget = await import("./budget");
    const profile = await import("./profile");
    expect(profile.readProfile()).toBeUndefined();
    expect(budget.readBudget()).toBeUndefined();
    expect(budget.readPurchases()).toEqual([]);
    s.setItem("tutin:da-mua", JSON.stringify([{ id: "a", name: "Ok", price_vnd: 5000, at: "2026-12-01T00:00:00.000Z" }, { id: "b", name: "", price_vnd: -1, at: "x" }, null, 5]));
    expect(budget.readPurchases().map((p) => p.id)).toEqual(["a"]);
  });
});
