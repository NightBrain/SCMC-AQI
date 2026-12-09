// กล่องเกณฑ์ AQI (เปิดจากปุ่ม i) ใช้ร่วมกันทั้งหน้าแรก (signage) และหน้ารายละเอียด (/detail)
// markup ของแต่ละหน้ามี <!--AQI_MODAL--> วางไว้ก่อน <script> ของหน้า เพื่อให้สคริปต์หากล่องนี้เจอตอนเริ่มทำงาน
// สี ช่วงค่า ชื่อระดับ และคำแนะนำด้านสุขภาพมาจากค่าตั้งในหลังบ้าน (ค่าเริ่มต้น = ข้อความทางการของ คพ.)
import { OFFICIAL_LEVELS } from './config/defaults';
import type { LevelConfig, LevelHealth } from './config/types';
import { levelInner, levelMax, levelStyle, modalRanges, OFFICIAL_HEALTH, tabInner, tabsOpen } from './aqi-modal-content';

export const AQI_MODAL_PLACEHOLDER = '<!--AQI_MODAL-->';

const HEAD = "<div class=\"aqi-modal\" id=\"aqi-modal\" hidden><div class=\"aqi-modal-backdrop\" data-close></div><div class=\"aqi-modal-box\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"aqi-modal-title\" tabindex=\"-1\"><div class=\"aqi-modal-head\"><span class=\"aqi-modal-icon\"><i class=\"fa-solid fa-lungs\"></i></span><div class=\"aqi-modal-title\"><h2 id=\"aqi-modal-title\">เกณฑ์ดัชนีคุณภาพอากาศ (AQI)</h2><p>ระดับและคำแนะนำด้านสุขภาพของประเทศไทย</p></div><button type=\"button\" class=\"aqi-modal-close\" data-close aria-label=\"ปิด\"><i class=\"fa-solid fa-xmark\"></i></button></div><div class=\"aqi-modal-body\">";
const TAIL = "</div></div></div>";

export function buildAqiModal(levels: LevelConfig[], health: LevelHealth[] = OFFICIAL_HEALTH): string {
  const ranges = modalRanges(levels);
  let tabs = tabsOpen(levels.length);
  let list = '<ol class="aqi-levels">';
  levels.forEach((l, i) => {
    tabs += '<button type="button" class="aqi-tab" role="tab" data-level="' + i + '" style="' + levelStyle(l) + '">' + tabInner(l, ranges[i]) + '</button>';
    list += '<li class="aqi-level" role="tabpanel" data-max="' + levelMax(levels, i) + '" style="' + levelStyle(l) + '">' + levelInner(l, health[i], i, ranges[i]) + '</li>';
  });
  return HEAD + tabs + '</div>' + list + '</ol>' + TAIL;
}

export const AQI_MODAL_MARKUP: string = buildAqiModal(OFFICIAL_LEVELS);

export function withAqiModal(markup: string, levels?: LevelConfig[], health?: LevelHealth[]): string {
  return markup.replace(AQI_MODAL_PLACEHOLDER, levels ? buildAqiModal(levels, health) : AQI_MODAL_MARKUP);
}
