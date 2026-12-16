/** Đổi tên địa điểm / địa chỉ dạng chữ thành tọa độ xã, phường (hoặc trung tâm tỉnh). Không gọi dịch vụ ngoài. */

export type Province = { name: string; lat: number; lng: number }
export type Ward = { name: string; province: string; lat: number; lng: number }
export type Gazetteer = { provinces: Province[]; wards: Ward[] }

/** Tên tỉnh trước sáp nhập 2025 -> tên hiện tại. */
const OLD_PROVINCES: Record<string, string> = {
  'ha giang': 'tuyen quang', 'yen bai': 'lao cai', 'bac kan': 'thai nguyen', 'vinh phuc': 'phu tho',
  'hoa binh': 'phu tho', 'bac giang': 'bac ninh', 'thai binh': 'hung yen', 'hai duong': 'hai phong',
  'ha nam': 'ninh binh', 'nam dinh': 'ninh binh', 'quang binh': 'quang tri', 'quang nam': 'da nang',
  'kon tum': 'quang ngai', 'binh dinh': 'gia lai', 'ninh thuan': 'khanh hoa', 'dak nong': 'lam dong',
  'binh thuan': 'lam dong', 'phu yen': 'dak lak', 'ba ria vung tau': 'ho chi minh',
  'binh duong': 'ho chi minh', 'binh phuoc': 'dong nai', 'long an': 'tay ninh', 'soc trang': 'can tho',
  'hau giang': 'can tho', 'ben tre': 'vinh long', 'tra vinh': 'vinh long', 'tien giang': 'dong thap',
  'bac lieu': 'ca mau', 'kien giang': 'an giang', 'dac lac': 'dak lak',
}

/** Bỏ dấu, dấu câu, viết thường; bọc khoảng trắng để so khớp nguyên từ. */
const fold = (s: string) =>
  ` ${s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
const lower = (s: string) => ` ${s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

export function findProvince(text: string, g: Gazetteer): Province | null {
  const hay = fold(text)
  // Tên nằm cuối chuỗi là tỉnh; tên đứng trước thường là đường, xã trùng tên tỉnh.
  let best: { at: number; name: string } | null = null
  const names = [...g.provinces.map((p) => [fold(p.name), fold(p.name)]), ...Object.entries(OLD_PROVINCES).map(([o, n]) => [` ${o} `, ` ${n} `])]
  for (const [alias, name] of names) {
    const at = hay.lastIndexOf(alias)
    if (at >= 0 && (!best || at > best.at)) best = { at, name }
  }
  return best ? (g.provinces.find((p) => fold(p.name) === best.name) ?? null) : null
}

/**
 * Các xã/phường có tên xuất hiện trong chuỗi, khớp tốt nhất trước: tên đứng sau "xã/phường/thị trấn",
 * rồi tên dài hơn. Người gõ không dấu thì so không dấu.
 */
export function findWards(text: string, g: Gazetteer, province: Province | null): Ward[] {
  const accented = text.normalize('NFD').match(/\p{M}|[đĐ]/u) !== null
  const norm = accented ? lower : fold
  const hay = norm(text)
  const marks = accented ? ['xã', 'phường', 'thị trấn', 'tt'] : ['xa', 'phuong', 'thi tran', 'tt']
  const scored: { ward: Ward; score: number }[] = []
  for (const ward of g.wards) {
    if (province && ward.province !== province.name) continue
    const name = norm(ward.name)
    if (!hay.includes(name)) continue
    // "TP Thái Nguyên", "tỉnh Cao Bằng" nói về tỉnh, không phải xã trùng tên.
    const places = hay.split(name).slice(0, -1).map((before) => before.trim())
    if (places.every((before) => /(^| )(tp|tỉnh|tinh|thành phố|thanh pho)$/.test(before))) continue
    const marked = marks.some((m) => hay.includes(` ${m}${name}`))
    scored.push({ ward, score: (marked ? 1000 : 0) + name.length })
  }
  const top = Math.max(0, ...scored.map((s) => s.score))
  return scored.filter((s) => s.score === top).map((s) => s.ward)
}
