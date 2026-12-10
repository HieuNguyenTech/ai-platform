/** Giới hạn số lượt trong một cửa sổ trượt 60 giây, lưu trong bộ nhớ (một instance). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = Date.now();

  constructor(private readonly perMinute: number) {}

  /** true = được phép; false = vượt giới hạn. */
  take(key: string): boolean {
    const now = Date.now();
    if (now - this.lastSweep > 60_000) this.sweep(now);
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (list.length >= this.perMinute) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (!v.some((t) => now - t < 60_000)) this.hits.delete(k);
    this.lastSweep = now;
  }
}
