import { expect, it } from 'vitest';
import { filterStations } from './station-search';

it('ค้นได้หลายคำ ไม่สนลำดับและตัวพิมพ์ คำว่าง = ทั้งหมด', () => {
  const list = [
    { name: 'มช. แม่เหียะ จ.เชียงใหม่', logo: { alt: 'DustBoy' } },
    { name: 'CMU AQM Station', logo: { alt: 'ACAIR' } },
  ];
  expect(filterStations(list, ' ')).toHaveLength(2);
  expect(filterStations(list, 'เชียงใหม่ แม่เหียะ')).toEqual([list[0]]);
  expect(filterStations(list, 'dustboy')).toEqual([list[0]]);
  expect(filterStations(list, 'cmu')).toEqual([list[1]]);
});
