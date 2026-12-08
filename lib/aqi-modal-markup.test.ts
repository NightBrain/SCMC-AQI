import { describe, expect, it } from 'vitest';
import { MARKUP as DETAIL_MARKUP } from '../app/(dashboard)/detail/markup';
import { MARKUP as SIGNAGE_MARKUP } from '../app/(signage)/markup';
import { AQI_LEVELS } from './aqi-levels';
import { AQI_MODAL_MARKUP, AQI_MODAL_PLACEHOLDER, withAqiModal } from './aqi-modal-markup';

describe('shared AQI criteria modal', () => {
  it.each([
    ['signage', SIGNAGE_MARKUP, '<script src="/js/signage.js">'],
    ['detail', DETAIL_MARKUP, '<script src="/js/dashboard.js">'],
  ])('%s page gets exactly one modal, placed before its script', (_name, markup, script) => {
    expect(markup.split(AQI_MODAL_PLACEHOLDER)).toHaveLength(2);
    const html = withAqiModal(markup);
    expect(html.split('id="aqi-modal"')).toHaveLength(2);
    expect(html.indexOf('id="aqi-modal"')).toBeLessThan(html.indexOf(script));
  });

  it('has one tab and one level per AQI level, with matching upper bounds', () => {
    const tabs = AQI_MODAL_MARKUP.match(/class="aqi-tab"/g) ?? [];
    const maxes = [...AQI_MODAL_MARKUP.matchAll(/data-max="(\d+)"/g)].map((m) => Number(m[1]));
    expect(tabs).toHaveLength(AQI_LEVELS.length);
    expect(maxes).toHaveLength(AQI_LEVELS.length);
    // ระดับสุดท้ายไม่มีเพดาน (ค่าใดก็ตามที่เกินระดับก่อนหน้า)
    expect(maxes.slice(0, -1)).toEqual(AQI_LEVELS.slice(0, -1).map((l) => l.max));
  });
});
