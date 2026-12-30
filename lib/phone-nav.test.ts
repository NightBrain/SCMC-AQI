import { describe, expect, it } from 'vitest';
import { phoneNavItems, type PhoneNavPage } from './phone-nav';

const hrefs = (base: string, page: PhoneNavPage) => phoneNavItems(base, page).map((it) => it.href);

describe('แถบเมนูล่างจอของโทรศัพท์', () => {
  it('สถานีหลักไปหน้าปกติ', () => {
    expect(hrefs('', 'home')).toEqual(['/', '/detail', '/calendar', '/map']);
  });

  it('สถานีอื่น: ทุกลิงก์อยู่กับสถานีเดิม', () => {
    expect(hrefs('/s/lamphun', 'map')).toEqual(['/s/lamphun', '/s/lamphun/detail', '/s/lamphun/calendar', '/s/lamphun/map']);
  });

  it.each(['home', 'detail', 'calendar', 'map'] as const)('หน้า %s: ลำดับเดียวกันทุกหน้า และมีหน้าที่เปิดอยู่หน้าเดียว', (page) => {
    const items = phoneNavItems('', page);
    expect(items.map((it) => it.page)).toEqual(['home', 'detail', 'calendar', 'map']);
    expect(items.filter((it) => it.current).map((it) => it.page)).toEqual([page]);
  });
});
