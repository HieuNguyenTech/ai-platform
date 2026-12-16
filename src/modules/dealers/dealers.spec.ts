import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findNearestDealers, mergeDealers, parseDealers, recommendDealers } from './dealers';

const HEADER = ['STT', 'Đại lý', 'SDT', 'Họ tên đại lý', 'Tỉnh Thành', 'Phường - Xã'];
const dealers = parseDealers(HEADER, [
  ['1', 'Đại lý Xa', '090', 'A', 'Cao Bằng', 'TT Quảng Uyên'],
  ['2', 'Đại lý Gần', '091', 'B', 'Bắc Ninh', 'Phường Võ Cường, TP Bắc Ninh'],
]);

test('xếp đại lý theo khoảng cách, hiểu cả chữ không dấu', () => {
  for (const place of ['Từ Sơn', 'tu son, bac ninh', 'tôi ở phường Từ Sơn']) {
    const r = findNearestDealers(place, dealers);
    assert.ok(r.ok);
    assert.equal(r.from, 'Từ Sơn, Bắc Ninh');
    assert.deepEqual(r.dealers.map((d) => d.name), ['Đại lý Gần', 'Đại lý Xa']);
    assert.ok((r.dealers[0] as unknown as { distanceKm: number }).distanceKm < 30);
  }
});

test('nhận tên tỉnh cũ, báo khi không tìm thấy', () => {
  const old = findNearestDealers('Hà Giang', dealers);
  assert.ok(old.ok && old.from === 'Tuyên Quang');
  const none = findNearestDealers('qwerty', dealers);
  assert.ok(!none.ok && none.reason === 'not_found');
});

test('bảng thường không phải danh sách đại lý; thiếu cột thì báo lỗi', () => {
  assert.deepEqual(parseDealers(['Sản phẩm', 'Giá'], [['GS55', '1']]), []);
  assert.throws(() => parseDealers(['Đại lý', 'SDT'], [['x', '1']]), /thiếu cột/);
});

const [far, near] = dealers;
const names = (r: ReturnType<typeof recommendDealers>) => (r.ok && 'dealers' in r ? r.dealers.map((d) => d.name) : null);

test('mỗi tiêu đề là một danh sách: lọc theo sản phẩm, bản mới thay bản cũ cùng tiêu đề', () => {
  const all = mergeDealers([
    { title: 'Đại lý bán GST999', dealers: [near] },
    { title: 'Đại lý bán GS55', dealers: [near, far] },
    { title: 'Đại lý bán GST999', dealers: [far] },
  ]);
  assert.equal(all.length, 2);
  assert.deepEqual(names(recommendDealers('Từ Sơn', all, ['gst 999'])), [near.name]);
  assert.deepEqual(names(recommendDealers('Từ Sơn', all, ['GST999', 'GS55'])), [near.name]);
});

test('cột Sản phẩm: khớp đúng tên, ưu tiên nơi bán đủ, không có thì tách theo từng loại', () => {
  const rows = parseDealers(['Đại lý', 'SDT', 'Tỉnh Thành', 'Phường - Xã', 'Sản phẩm'], [
    ['Gần', '1', 'Bắc Ninh', 'Võ Cường', 'GS55'],
    ['Xa', '2', 'Cao Bằng', 'Quảng Uyên', 'GS55, GST999'],
    ['Khác', '3', 'Cao Bằng', 'Quảng Uyên', 'ABC'],
  ]);
  assert.deepEqual(rows[1].products, ['GS55', 'GST999']);
  const all = mergeDealers([{ title: 'Danh sách đại lý', dealers: rows }]);
  assert.deepEqual(names(recommendDealers('Từ Sơn', all, ['GS55', 'GST999'])), ['Xa']);
  assert.equal(recommendDealers('Từ Sơn', all, ['GS5']).ok, false);
  const split = recommendDealers('Từ Sơn', all, ['GST999', 'ABC', 'XYZ']);
  assert.ok(split.ok && 'byProduct' in split);
  assert.deepEqual(split.byProduct.map((x) => x.product), ['GST999', 'ABC']);
  assert.match(split.message, /XYZ/);
});

test('một danh sách chung không ghi sản phẩm: mặc định đại lý nào cũng bán, có dặn gọi hỏi', () => {
  const all = mergeDealers([{ title: 'Danh sách đại lý', dealers: [near, far] }]);
  const r = recommendDealers('Từ Sơn', all, ['GST999']);
  assert.deepEqual(names(r), [near.name, far.name]);
  assert.ok(r.ok && 'note' in r);
  assert.match(r.note, /gọi trước/);
});

test('khách nói tên vùng: liệt kê đại lý trong vùng, theo tỉnh ghi trong file', () => {
  const rows = parseDealers(HEADER, [
    ['1', 'Gia Lai', '1', '', 'Gia Lai', 'x'],
    ['2', 'Đắk Lắk', '2', '', 'Đắc Lắc', 'x'],
    ['3', 'Bình Định', '3', '', 'Bình Định', 'x'],
  ]);
  for (const place of ['Tây Nguyên', 'khu vực tay nguyen']) {
    const r = findNearestDealers(place, rows);
    assert.ok(r.ok);
    assert.deepEqual(r.dealers.map((d) => d.name).sort(), ['Gia Lai', 'Đắk Lắk']);
  }
  const none = findNearestDealers('miền Tây', rows);
  assert.ok(!none.ok && none.reason === 'no_dealer_in_region');
});
