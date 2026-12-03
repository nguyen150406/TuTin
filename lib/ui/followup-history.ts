// F2: lịch sử hỏi tiếp chỉ nằm trên máy người dùng (localStorage theo id lượt kiểm). Server không lưu câu hỏi.

export type Turn = { q: string; a: string; sources?: { title: string; url: string }[] };

export const MAX_TURNS = 6;
const key = (id: string) => `tutin.hoi.${id}`;

const isTurn = (x: unknown): x is Turn => Boolean(x && typeof x === "object" && typeof (x as Turn).q === "string" && typeof (x as Turn).a === "string");

function store(s?: Storage | null): Storage | undefined {
  if (s !== undefined) return s ?? undefined;
  try {
    return typeof window !== "undefined" ? window.localStorage : undefined;
  } catch {
    return undefined; // Safari chế độ riêng tư / chặn cookie
  }
}

export function loadHistory(id: string, s?: Storage | null): Turn[] {
  try {
    const raw = store(s)?.getItem(key(id));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(isTurn).slice(-MAX_TURNS) : [];
  } catch {
    return [];
  }
}

export function saveHistory(id: string, turns: Turn[], s?: Storage | null): Turn[] {
  const kept = turns.slice(-MAX_TURNS);
  try {
    store(s)?.setItem(key(id), JSON.stringify(kept));
  } catch {
    // Hết chỗ / bị chặn: vẫn hiện trong trang, chỉ không nhớ khi tải lại.
  }
  return kept;
}

/** Phần gửi server (FollowupBody): chỉ câu hỏi + câu trả lời, cắt đúng giới hạn. */
export function historyForServer(turns: Turn[]): { q: string; a: string }[] {
  return turns.slice(-MAX_TURNS).map((t) => ({ q: t.q.slice(0, 300), a: t.a.slice(0, 1500) }));
}
