/** ค้นชื่อสถานี: ทุกคำที่พิมพ์ (คั่นด้วยช่องว่าง) ต้องอยู่ในชื่อหรือชื่อแหล่งข้อมูล ไม่สนลำดับและตัวพิมพ์ */
export function filterStations<T extends { name: string; logo: { alt: string } }>(list: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((s) => {
    const text = (s.name + ' ' + s.logo.alt).toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
