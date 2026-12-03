// Đọc / ghi localStorage an toàn. Trình duyệt chặn lưu trữ (iPhone "Chặn mọi cookie", Chrome chặn dữ liệu trang)
// thì chỉ cần đụng tới `localStorage` là ném SecurityError; đầy bộ nhớ thì setItem ném QuotaExceededError.
// Khi đó coi như chưa có dữ liệu và báo "chưa lưu được", không để vỡ cả trang.

function store(): Storage | undefined {
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function lsGet(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** true = đã lưu. */
export function lsSet(key: string, value: string): boolean {
  try {
    const s = store();
    if (!s) return false;
    s.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function lsRemove(key: string): boolean {
  try {
    const s = store();
    if (!s) return false;
    s.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Câu báo chung khi trình duyệt không cho lưu trên máy. */
export const STORAGE_BLOCKED = "Trình duyệt đang chặn lưu trên máy (chế độ riêng tư hoặc chặn cookie), nên TuTin chưa lưu được.";
