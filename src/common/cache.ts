/** Cache trong RAM có hạn dùng và giới hạn số phần tử (xóa phần tử cũ nhất). Chỉ đúng khi chạy một instance. */
export class TtlCache<V> {
  private readonly map = new Map<string, { v: V; exp: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly max = 500,
  ) {}

  get(key: string): V | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    return e.v;
  }

  set(key: string, v: V): V {
    this.map.delete(key);
    this.map.set(key, { v, exp: Date.now() + this.ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
    return v;
  }

  /** Lấy từ cache, không có thì gọi `load` rồi lưu. Lỗi không được cache. */
  async wrap(key: string, load: () => Promise<V>): Promise<V> {
    const hit = this.get(key);
    return hit !== undefined ? hit : this.set(key, await load());
  }

  delete(key: string) {
    this.map.delete(key);
  }

  deleteWhere(pred: (key: string) => boolean) {
    for (const k of this.map.keys()) if (pred(k)) this.map.delete(k);
  }

  clear() {
    this.map.clear();
  }
}

/** Cấu hình chatbot dùng cho mỗi lượt chat (kèm khóa Dify đã giải mã), 30 giây. */
export const runtimeCache = new TtlCache<any>(30_000, 200);
/** Kết quả kiểm tra khóa API của chatbot: key = `slug|sha256(khóa)`, 30 giây. */
export const keyCache = new TtlCache<any>(30_000, 500);
/** Số tin nhắn hôm nay và token tháng này của từng chatbot, 10 giây. */
export const budgetCache = new TtlCache<{ today: number; tokens: number }>(10_000, 200);
/** Kết quả tìm kiếm. TTL ngắn phòng khi worker chạy tiến trình riêng và không xóa được cache này. */
export const searchCache = new TtlCache<any>(120_000, 500);

/** Gọi khi cấu hình, khóa hoặc luật của chatbot đổi. */
export function invalidateCollection(slug: string) {
  runtimeCache.delete(slug);
  keyCache.deleteWhere((k) => k.startsWith(`${slug}|`));
  budgetCache.delete(slug);
  // Luật lọc của chatbot nằm trong khóa tìm kiếm (không theo slug), nên bỏ cả cache tìm kiếm cho chắc.
  searchCache.clear();
}

/** Gọi khi nội dung đã index thay đổi (index xong, xóa, sửa đoạn) để lần tìm kiếm sau thấy dữ liệu mới. */
export function invalidateContent() {
  searchCache.clear();
}
