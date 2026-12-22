/** ค้นชื่อสถานี: ทุกคำที่พิมพ์ (คั่นด้วยช่องว่าง) ต้องอยู่ในชื่อหรือชื่อแหล่งข้อมูล ไม่สนลำดับและตัวพิมพ์ (ใช้ var: รวมอยู่ในสคริปต์ ES5 ด้วย) */
export function filterStations<T extends { name: string; logo: { alt: string } | null }>(list: T[], query: string): T[] {
  var words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter(function (s) {
    var text = (s.name + ' ' + (s.logo ? s.logo.alt : '')).toLowerCase();
    return words.every(function (w) {
      return text.indexOf(w) >= 0;
    });
  });
}
