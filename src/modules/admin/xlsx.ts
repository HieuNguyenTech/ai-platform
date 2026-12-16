import type { Cell, Worksheet } from 'exceljs';
import { esc } from '../../common/text';
import { parseDealers } from '../dealers/dealers';

/** Cột dùng để gom hàng theo khu vực, xét theo thứ tự ưu tiên. */
const AREA_HEADERS = [/(?<!\p{L})(tỉnh|thành phố)(?!\p{L})/iu, /(?<!\p{L})(khu vực|vùng|miền|địa bàn)(?!\p{L})/iu];

function cellText(cell: Cell): string {
  let v: any = cell.value;
  if (v && typeof v === 'object' && 'result' in v) v = v.result;
  else if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) v = null;
  if (v == null || (typeof v === 'object' && 'error' in v)) return '';
  if (v instanceof Date) return v.toLocaleDateString('vi-VN', { timeZone: 'UTC' });
  if (typeof v === 'object') v = v.richText ? v.richText.map((t: any) => t.text).join('') : (v.text ?? '');
  return String(v).replace(/\s+/g, ' ').trim();
}

function readRows(ws: Worksheet): string[][] {
  const rows: string[][] = [];
  ws.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell((cell, col) => (cells[col - 1] = cellText(cell)));
    if (cells.some(Boolean)) rows.push(cells);
  });
  return rows;
}

const line = (header: string[], row: string[], skip: number) =>
  Array.from(row, (v, i) => (v && i !== skip && !/^stt$/i.test(header[i] ?? '') ? (header[i] ? `${header[i]}: ${v}` : v) : ''))
    .filter(Boolean)
    .join('; ');

/**
 * Một sheet -> HTML. Mỗi hàng là một mục mang theo tên cột, để đoạn nào cũng tự đọc hiểu được.
 * Có cột tỉnh/khu vực thì gom thành cặp hỏi-đáp cho từng khu vực: bộ chia đoạn giữ nguyên cặp, hỏi một nơi là ra đủ danh sách.
 */
function headerAt(rows: string[][]) {
  return Math.max(rows.findIndex((r) => new Set(r.filter(Boolean)).size > 1), 0);
}

function sheetToHtml(name: string, rows: string[][]): string {
  // Hàng tiêu đề bảng là hàng đầu tiên có từ 2 giá trị khác nhau; phía trên nó là tên bảng (thường là ô gộp).
  const at = headerAt(rows);
  const header = Array.from(rows[at], (h) => h ?? '');
  const data = rows.slice(at + 1);
  const intro = rows.slice(0, at).map((r) => `<p>${esc([...new Set(r.filter(Boolean))].join(' '))}</p>`);
  if (!data.length) return [...intro, `<p>${esc(rows[at].filter(Boolean).join('; '))}</p>`].join('\n');

  const area = AREA_HEADERS.map((re) => header.findIndex((h) => re.test(h))).find((i) => i >= 0) ?? -1;
  if (area < 0) {
    const items = data.map((r) => `<li>${esc(line(header, r, -1))}</li>`);
    return [`<h2>${esc(name)}</h2>`, ...intro, `<ul>${items.join('')}</ul>`].join('\n');
  }

  const groups = new Map<string, string[][]>();
  for (const r of data) {
    const key = r[area] || 'chưa rõ';
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  const label = header[area];
  const pair = (q: string, a: string) => `<h2>${esc(`Hỏi: ${q}`)}</h2>\n<p>${esc(`Đáp: ${a}`).replace(/\n/g, '<br>')}</p>`;
  const summary = [...groups].map(([k, l]) => `${k} (${l.length})`).join(', ');
  return [
    ...intro,
    pair(`${name} có ở những ${label} nào?`, `Tổng cộng ${data.length} mục: ${summary}.`),
    ...[...groups].map(([key, list]) =>
      pair(`${name} tại ${label} ${key} gồm những gì?`, `${label} ${key} có ${list.length} mục:\n${list.map((r) => `- ${line(header, r, area)}`).join('\n')}`),
    ),
  ].join('\n');
}

/** File .xlsx -> HTML, kèm danh sách đại lý (có tọa độ) nếu file có. Bỏ qua sheet ẩn và sheet trống. */
export async function readXlsx(buf: Buffer, asDealerList = false) {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  await wb.xlsx.load(buf as any);
  const sheets = wb.worksheets
    .filter((ws) => ws.state === 'visible')
    .map((ws) => ({ name: ws.name, rows: readRows(ws) }))
    .filter((s) => s.rows.length);
  // Chỉ đọc đại lý khi người up đánh dấu: bảng khác (doanh số...) cũng có thể có cột "Đại lý".
  const dealers = (asDealerList ? sheets : []).flatMap(({ rows }) => {
    const at = headerAt(rows);
    return parseDealers(rows[at], rows.slice(at + 1));
  });
  if (asDealerList && !dealers.length) throw new Error('Không thấy dòng đại lý nào: cần cột "Đại lý", "SDT", "Tỉnh Thành", "Phường - Xã"');
  return { html: sheets.map((s) => sheetToHtml(s.name, s.rows)).join('\n'), dealers };
}
