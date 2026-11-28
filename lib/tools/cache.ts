// Cache nhỏ trong bộ nhớ cho công cụ (giảm gọi lại Tiki / Tavily / trang bán lẻ trong cùng phiên).
// Cache kết quả kiểm tra 24h nằm ở Postgres (SAA-13); cache này chỉ sống trong một tiến trình.

export class TtlCache<V> {
  private store = new Map<string, { value: V; until: number }>();

  constructor(
    private ttlMs: number,
    private max = 500,
  ) {}

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.until < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: V): void {
    if (this.store.size >= this.max) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { value, until: Date.now() + this.ttlMs });
  }

  async wrap(key: string, fn: () => Promise<V>): Promise<V> {
    const hit = this.get(key);
    if (hit !== undefined) return hit;
    const value = await fn();
    this.set(key, value);
    return value;
  }
}
