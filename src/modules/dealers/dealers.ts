import places from '../../data/vn-places.json';
import { findProvince, findWards, type Gazetteer } from './places';

export interface Dealer {
  name: string;
  contact: string;
  phone: string;
  address: string;
  lat: number;
  lng: number;
  /** true: chỉ biết tỉnh, tọa độ đặt ở trung tâm tỉnh. */
  approximate: boolean;
  /** Từ cột "Sản phẩm"; không có thì tiêu đề danh sách cho biết đại lý bán gì. */
  products?: string[];
}

const gazetteer = places as Gazetteer;

const COLUMNS = {
  name: /^(tên )?đại lý$/,
  province: /tỉnh/,
  ward: /phường|xã|địa chỉ/,
  phone: /sdt|sđt|điện thoại/,
  contact: /họ tên|người đại diện|chủ đại lý/,
  products: /sản phẩm/,
};

/**
 * Bảng có cột "Đại lý" là danh sách đại lý: gán tọa độ cho từng dòng. Bảng khác trả về [].
 * Thiếu cột hoặc sai tên tỉnh thì ném lỗi, để file lỗi không thay danh sách đang dùng.
 */
export function parseDealers(header: string[], rows: string[][]): Dealer[] {
  const names = header.map((h) => (h ?? '').normalize('NFC').toLowerCase().trim());
  const col = (re: RegExp, not = -1) => names.findIndex((h, i) => i !== not && re.test(h));
  const name = col(COLUMNS.name);
  if (name < 0) return [];
  const at = {
    province: col(COLUMNS.province),
    ward: col(COLUMNS.ward),
    phone: col(COLUMNS.phone),
    contact: col(COLUMNS.contact, name),
    products: col(COLUMNS.products, name),
  };
  const missing = [at.province < 0 && 'Tỉnh Thành', at.ward < 0 && 'Phường - Xã (hoặc Địa chỉ)', at.phone < 0 && 'SDT'].filter(Boolean);
  if (missing.length) throw new Error(`Danh sách đại lý thiếu cột: ${missing.join(', ')}`);

  return rows
    .filter((r) => r[name])
    .map((r) => {
      const cell = (i: number) => (i < 0 ? '' : (r[i] ?? ''));
      const province = findProvince(cell(at.province), gazetteer);
      if (!province) throw new Error(`Đại lý "${r[name]}": không nhận ra tỉnh "${cell(at.province)}"`);
      const ward = findWards(cell(at.ward), gazetteer, province)[0];
      const { lat, lng } = ward ?? province;
      return {
        name: r[name],
        contact: cell(at.contact),
        phone: cell(at.phone),
        address: [cell(at.ward), cell(at.province)].filter(Boolean).join(', '),
        lat,
        lng,
        approximate: !ward,
        ...(cell(at.products) ? { products: splitProducts(cell(at.products)) } : {}),
      };
    });
}

/** "GS55, GST999" -> từng sản phẩm. */
export const splitProducts = (s: string) => s.split(/[,;+]/).map((p) => p.trim()).filter(Boolean);

const rad = (d: number) => (d * Math.PI) / 180;

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Vùng miền -> tỉnh theo tên trước sáp nhập, đúng như ghi trong file đại lý (Bình Định nay thuộc Gia Lai nhưng không phải Tây Nguyên). */
const NORTHWEST = 'Lai Châu,Điện Biên,Sơn La,Hòa Bình,Lào Cai,Yên Bái';
const NORTHEAST = 'Hà Giang,Cao Bằng,Bắc Kạn,Tuyên Quang,Lạng Sơn,Thái Nguyên,Bắc Giang,Phú Thọ,Quảng Ninh';
const RED_RIVER = 'Hà Nội,Vĩnh Phúc,Bắc Ninh,Hải Dương,Hải Phòng,Hưng Yên,Thái Bình,Hà Nam,Nam Định,Ninh Bình,Quảng Ninh';
const NORTH_CENTRAL = 'Thanh Hóa,Nghệ An,Hà Tĩnh,Quảng Bình,Quảng Trị,Thừa Thiên Huế,Huế';
const SOUTH_CENTRAL = 'Đà Nẵng,Quảng Nam,Quảng Ngãi,Bình Định,Phú Yên,Khánh Hòa,Ninh Thuận,Bình Thuận';
const HIGHLANDS = 'Kon Tum,Gia Lai,Đắk Lắk,Đắc Lắc,Đắk Nông,Lâm Đồng';
const SOUTHEAST = 'Hồ Chí Minh,Bình Dương,Bà Rịa Vũng Tàu,Đồng Nai,Bình Phước,Tây Ninh';
const MEKONG = 'Long An,Tiền Giang,Bến Tre,Trà Vinh,Vĩnh Long,Đồng Tháp,An Giang,Kiên Giang,Cần Thơ,Hậu Giang,Sóc Trăng,Bạc Liêu,Cà Mau';
const REGIONS: [string, string[], string][] = [
  ['Tây Nguyên', ['tay nguyen'], HIGHLANDS],
  ['Tây Bắc', ['tay bac'], NORTHWEST],
  ['Đông Bắc', ['dong bac'], NORTHEAST],
  ['Đồng bằng sông Hồng', ['dong bang song hong', 'dong bang bac bo'], RED_RIVER],
  ['Bắc Trung Bộ', ['bac trung bo'], NORTH_CENTRAL],
  ['Nam Trung Bộ', ['nam trung bo'], SOUTH_CENTRAL],
  ['Đông Nam Bộ', ['dong nam bo'], SOUTHEAST],
  ['Miền Tây', ['mien tay', 'tay nam bo', 'dong bang song cuu long'], MEKONG],
  ['Miền Bắc', ['mien bac'], [NORTHWEST, NORTHEAST, RED_RIVER].join()],
  ['Miền Trung', ['mien trung'], [NORTH_CENTRAL, SOUTH_CENTRAL].join()],
  ['Miền Nam', ['mien nam'], [SOUTHEAST, MEKONG].join()],
];

const words = (s: string) => ` ${s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Khách chỉ nói vùng: không tính được khoảng cách, nên liệt kê đại lý trong vùng theo tỉnh. */
function dealersInRegion([region, , provinces]: (typeof REGIONS)[number], list: Dealer[]) {
  const inside = new Set(provinces.split(',').map(key));
  const provinceOf = (d: Dealer) => d.address.split(',').pop()!.trim();
  const found = list.filter((d) => inside.has(key(provinceOf(d)))).sort((a, b) => provinceOf(a).localeCompare(provinceOf(b), 'vi'));
  if (!found.length) return { ok: false as const, reason: 'no_dealer_in_region', message: `Chưa có đại lý ở khu vực ${region}.` };
  return {
    ok: true as const,
    from: region,
    note: `Khách mới nói vùng ${region}: có ${found.length} đại lý. Nêu danh sách và hỏi khách ở tỉnh, xã nào để chỉ nơi gần nhất.`,
    dealers: found.slice(0, 10).map(({ lat, lng, ...d }) => d),
  };
}

export function findNearestDealers(place: string, list: Dealer[], limit = 3) {
  const province = findProvince(place, gazetteer);
  const region = province ? undefined : REGIONS.find(([, names]) => names.some((n) => words(place).includes(` ${n} `)));
  if (region) return dealersInRegion(region, list);
  const wards = findWards(place, gazetteer, province);
  const provinces = [...new Set(wards.map((w) => w.province))];
  if (provinces.length > 1) {
    return { ok: false as const, reason: 'ambiguous', message: `Có nhiều nơi tên này. Hỏi khách đang ở tỉnh nào: ${provinces.join(', ')}.` };
  }
  const origin = wards[0] ?? province;
  if (!origin) return { ok: false as const, reason: 'not_found', message: 'Không tìm thấy địa điểm. Hỏi khách tên xã/phường và tỉnh, thành.' };
  return {
    ok: true as const,
    from: wards[0] ? `${wards[0].name}, ${wards[0].province}` : origin.name,
    note: wards[0]
      ? 'Khoảng cách đường chim bay, ước lượng theo trung tâm xã/phường; đường đi thực tế xa hơn.'
      : 'Chỉ xác định được tỉnh, khoảng cách tính từ trung tâm tỉnh. Nên hỏi thêm xã/phường.',
    dealers: list
      .map(({ lat, lng, ...d }) => ({ ...d, distanceKm: Math.round(distanceKm(origin, { lat, lng })) }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limit),
  };
}

export interface DealerList {
  title: string;
  dealers: Dealer[];
}

/** Bỏ dấu, khoảng trắng: "GST 999" và "gst999" là một. */
const key = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

export type MergedDealer = Dealer & { products: string[]; lists: string[] };

const union = (a: string[], b: string[]) => [...a, ...b.filter((x) => !a.some((y) => key(y) === key(x)))];

/**
 * Mỗi tiêu đề là một danh sách; `lists` xếp mới nhất trước, cùng tiêu đề thì bản mới thay bản cũ.
 * Đại lý (cùng tên và số điện thoại) nằm ở nhiều danh sách được gộp làm một, cộng dồn sản phẩm.
 * `lists` của đại lý chỉ gồm danh sách không ghi sản phẩm theo dòng, vì khi đó tiêu đề mới là thứ cho biết họ bán gì.
 */
export function mergeDealers(all: DealerList[]) {
  const latest = new Map<string, DealerList>();
  for (const l of all) if (!latest.has(key(l.title))) latest.set(key(l.title), l);
  const merged = new Map<string, MergedDealer>();
  for (const l of latest.values()) {
    for (const x of l.dealers) {
      const id = `${key(x.name)}|${key(x.phone)}`;
      const products = x.products ?? [];
      const lists = products.length ? [] : [l.title];
      const cur = merged.get(id);
      if (cur) {
        cur.products = union(cur.products, products);
        cur.lists = union(cur.lists, lists);
      } else merged.set(id, { ...x, products, lists });
    }
  }
  return [...merged.values()];
}

/** Cột "Sản phẩm" phải khớp đúng tên (GS5 không phải GS55); tiêu đề thì chỉ cần chứa tên. */
const sells = (d: MergedDealer, product: string) =>
  d.products.some((p) => key(p) === key(product)) || d.lists.some((title) => key(title).includes(key(product)));

/**
 * Đại lý gần nhất theo sản phẩm khách hỏi. Hỏi nhiều sản phẩm thì ưu tiên nơi bán đủ;
 * không nơi nào bán đủ thì trả nơi gần nhất cho từng loại.
 */
export function recommendDealers(place: string, dealers: MergedDealer[], products: string[] = [], limit = 3) {
  // Chỉ có một danh sách chung, không ghi sản phẩm: mặc định đại lý nào cũng bán, nhưng phải dặn khách hỏi lại.
  const titles = new Set(dealers.flatMap((d) => d.lists));
  const unrecorded = titles.size === 1 && dealers.every((d) => !d.products.length);
  if (products.length && unrecorded && !products.some((p) => dealers.some((d) => sells(d, p)))) {
    const result = findNearestDealers(place, dealers, limit);
    return result.ok
      ? { ...result, note: `${result.note} Danh sách không ghi đại lý bán sản phẩm nào: dặn khách gọi trước để hỏi còn hàng.` }
      : result;
  }

  const complete = dealers.filter((d) => products.every((p) => sells(d, p)));
  if (complete.length) return findNearestDealers(place, complete, limit);

  const perProduct = products.map((product) => ({ product, dealers: dealers.filter((d) => sells(d, product)) }));
  const found = perProduct.filter((x) => x.dealers.length);
  const missing = perProduct.filter((x) => !x.dealers.length).map((x) => x.product);
  if (!found.length) {
    const known = union([], dealers.flatMap((d) => [...d.products, ...d.lists]));
    return { ok: false as const, reason: 'unknown_product', message: `Không có đại lý bán ${missing.join(', ')}. Hiện có: ${known.join(', ')}.` };
  }
  const results = found.map((x) => ({ product: x.product, result: findNearestDealers(place, x.dealers, limit) }));
  const failed = results.find((x) => !x.result.ok);
  if (failed) return failed.result;
  return {
    ok: true as const,
    message:
      'Không đại lý nào bán đủ các sản phẩm khách hỏi; dưới đây là đại lý gần nhất cho từng sản phẩm.' +
      (missing.length ? ` Chưa có đại lý bán: ${missing.join(', ')}.` : ''),
    byProduct: results,
  };
}
