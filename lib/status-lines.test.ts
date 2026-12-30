import { describe, expect, it } from 'vitest';
import { AQI_LEVELS } from './aqi-levels';
import { pickLines, twoLineOptions } from './status-lines';

describe('twoLineOptions', () => {
  it('แบ่งก่อนคำเชื่อม ไม่ตัดกลางคำ', () => {
    expect(twoLineOptions(AQI_LEVELS[3].text)).toEqual([['คุณภาพอากาศเริ่มมีผลกระทบ', 'ต่อสุขภาพ']]);
    expect(twoLineOptions(AQI_LEVELS[4].text)).toEqual([['คุณภาพอากาศมีผลกระทบ', 'ต่อสุขภาพ']]);
  });
  it('ข้อความที่ไม่มีจุดแบ่ง = ไม่มีตัวเลือก', () => {
    expect(twoLineOptions('คุณภาพอากาศดีมาก')).toEqual([]);
    expect(twoLineOptions('')).toEqual([]);
  });
  it('แบ่งที่ช่องว่างและตัดช่องว่างทิ้ง', () => {
    expect(twoLineOptions('อากาศแย่ งดออกนอกบ้าน')).toEqual([['อากาศแย่', 'งดออกนอกบ้าน']]);
    expect(twoLineOptions('งดวิ่ง และปั่นจักรยาน')).toEqual([['งดวิ่ง', 'และปั่นจักรยาน']]);
  });
  it('ไม่แบ่งคำว่า ติดต่อ และไม่แบ่งที่ต้นหรือท้ายข้อความ', () => {
    expect(twoLineOptions('โปรดติดต่อเจ้าหน้าที่')).toEqual([]);
    expect(twoLineOptions(' ต่อสุขภาพ ')).toEqual([]);
  });
});

describe('pickLines', () => {
  // จำลองขนาดข้อความ: กว้าง 1 ต่อตัวอักษร สูง 1 ต่อบรรทัด
  const measure = (lines: string[]) => ({ w: Math.max(...lines.map((l) => l.length)), h: lines.length });
  it('พอดีอยู่แล้ว = บรรทัดเดียว ขนาดเต็ม', () => {
    expect(pickLines('อากาศดี', { w: 100, h: 1 }, measure)).toEqual({ lines: ['อากาศดี'], scale: 1 });
  });
  it('พื้นที่เตี้ย: ย่อเป็นบรรทัดเดียว', () => {
    const r = pickLines('aaaaa bbbbb', { w: 10, h: 1 }, measure);
    expect(r.lines).toEqual(['aaaaa bbbbb']);
    expect(r.scale).toBe(0.9);
  });
  it('พื้นที่สูงแต่แคบ: สองบรรทัดตัวใหญ่กว่า', () => {
    expect(pickLines('aaaaa bbbbb', { w: 5, h: 2 }, measure)).toEqual({ lines: ['aaaaa', 'bbbbb'], scale: 1 });
  });
  it('วัดขนาดไม่ได้ (0) = ไม่ย่อ', () => {
    expect(pickLines('aaa', { w: 0, h: 0 }, () => ({ w: 0, h: 0 })).scale).toBe(1);
  });
});
