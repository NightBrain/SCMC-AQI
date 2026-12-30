// รายการในแถบเมนูล่างจอของโทรศัพท์ (components/PhoneNav.tsx) ลำดับเดียวกันทุกหน้า
export type PhoneNavPage = 'home' | 'detail' | 'calendar' | 'map';

const ITEMS: { page: PhoneNavPage; path: string; icon: string; label: string }[] = [
  { page: 'home', path: '', icon: 'fa-house', label: 'หน้าแรก' },
  { page: 'detail', path: '/detail', icon: 'fa-chart-pie', label: 'รายละเอียด' },
  { page: 'calendar', path: '/calendar', icon: 'fa-calendar-days', label: 'ปฏิทิน' },
  { page: 'map', path: '/map', icon: 'fa-map-location-dot', label: 'แผนที่' },
];

/** base = '' ของสถานีหลัก หรือ '/s/<slug>' ของสถานีอื่น (ลิงก์ต้องอยู่กับสถานีเดิม) */
export function phoneNavItems(base: string, current: PhoneNavPage) {
  return ITEMS.map((it) => ({ page: it.page, icon: it.icon, label: it.label, href: (base + it.path) || '/', current: it.page === current }));
}
