/** Tạo mã từ tên tiếng Việt: "Tư vấn canh tác" -> "tu-van-canh-tac". */
export function slugify(input: string, max = 60) {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
}

export const SLUG_PATTERN = '[a-z0-9][a-z0-9_\\-]{1,99}';
