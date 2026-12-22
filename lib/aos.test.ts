import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { AOS_PAGES, aosMark, type AosPage } from './aos';

const pages = Object.keys(AOS_PAGES) as AosPage[];

it.each(pages)('หน้า %s: สคริปต์เป็น ES5 ที่ parse ได้ และหน่วงเป็นทวีคูณของ 50 ไม่เกิน 400', (page) => {
  const js = aosMark(page);
  expect(() => new Function(js)).not.toThrow();
  expect(js).not.toMatch(/=>|\blet\b|\bconst\b|`|<\//);
  for (const [, , delay, step] of AOS_PAGES[page]) {
    expect(delay % 50 || step % 50).toBe(0);
    expect(delay + step * 3).toBeLessThanOrEqual(400);
  }
});

it('selector ของหน้าแรกและหน้ารายละเอียดยังมีอยู่ใน markup', () => {
  const src = { home: 'app/(signage)/markup.ts', detail: 'app/(dashboard)/detail/markup-v3.ts' };
  for (const page of ['home', 'detail'] as const) {
    const html = readFileSync(src[page], 'utf8').replace(/\\"/g, '"');
    for (const [sel] of AOS_PAGES[page]) {
      const last = sel.split(' ').pop()!;
      const re = last[0] === '#' ? new RegExp(`id="${last.slice(1)}"`) : last[0] === '.' ? new RegExp(`class="([^"]* )?${last.slice(1)}[ "]`) : new RegExp(`<${last}[ >]`);
      expect(html, sel).toMatch(re);
    }
  }
});
