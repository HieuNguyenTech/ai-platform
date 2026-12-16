import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook } from 'exceljs';
import { chunkHtml } from '../ingestion/chunker';
import { toIngestItem } from './manual-import';

async function importRows(rows: unknown[][], dealerList = false) {
  const wb = new Workbook();
  wb.addWorksheet('Đại lý').addRows(rows);
  const data = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
  const item = await toIngestItem({ title: 'Đại lý', dealerList, file: { name: 'a.xlsx', data } });
  return Object.assign(chunkHtml(item.content), { dealers: item.metadata.dealers as unknown[] | undefined });
}

test('xlsx có cột tỉnh: mỗi tỉnh một đoạn chứa đủ các hàng', async () => {
  const rows = Array.from({ length: 20 }, (_, i) => [i + 1, `Đại lý số ${i}`, '0900000000', 'Xã A', i % 2 ? 'Sơn La' : 'Cao Bằng']);
  const chunks = await importRows([['DANH SÁCH ĐẠI LÝ'], ['STT', 'Đại lý', 'SDT', 'Phường - Xã', 'Tỉnh Thành'], ...rows]);
  const sonLa = chunks.filter((c) => c.content.includes('Tỉnh Thành Sơn La có 10 mục'));
  assert.equal(sonLa.length, 1);
  for (let i = 1; i < 20; i += 2) assert.ok(sonLa[0].content.includes(`Đại lý: Đại lý số ${i};`));
  assert.ok(!sonLa[0].content.includes('STT:'));
});

test('xlsx không có cột khu vực: mỗi hàng mang tên cột', async () => {
  const chunks = await importRows([['Sản phẩm', 'Giá'], ['GS55', 120000]]);
  assert.match(chunks[0].content, /Sản phẩm: GS55; Giá: 120000/);
});

test('chỉ file được đánh dấu mới thành danh sách đại lý', async () => {
  const report = [['Đại lý', 'Doanh số'], ['A', 10]];
  assert.equal((await importRows(report)).dealers, undefined);
  await assert.rejects(importRows(report, true), /thiếu cột/);
  const list = [['Đại lý', 'SDT', 'Tỉnh Thành', 'Phường - Xã'], ['A', '090', 'Sơn La', 'x']];
  assert.equal((await importRows(list, true)).dealers?.length, 1);
});
