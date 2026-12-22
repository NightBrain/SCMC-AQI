// เอฟเฟกต์ AOS (Animate On Scroll) ของหน้าแรก หน้ารายละเอียด และหน้าแผนที่
// ย้อนกลับ: เอา aos ออกจาก StationMarkup / MapView แล้วลบ import app/aos.css ในแต่ละ layout
//
// ใส่ data-aos ด้วยสคริปต์สั้น ๆ ในหน้า ไม่เขียนไว้ใน markup: CSS ของ AOS ซ่อนทุกอย่างที่มี data-aos จนกว่าสคริปต์จะทำงาน
// จอ signage หรือเบราว์เซอร์รุ่นเก่าที่รันสคริปต์ไม่ได้จึงยังเห็นข้อมูลครบ

/** [selector, เอฟเฟกต์, หน่วงของตัวแรก (ms), หน่วงเพิ่มต่อตัวถัดไป (ms)] หน่วงต้องเป็นทวีคูณของ 50 ตามที่ AOS รองรับ */
type Item = [selector: string, effect: 'fade-up' | 'fade-down' | 'appear', delay: number, step: number];

export const AOS_PAGES = {
  home: [
    ['.header-text', 'fade-down', 0, 0],
    ['.main-card', 'fade-up', 100, 0],
    ['#status-text-large', 'fade-up', 200, 0],
    ['.footer-info', 'fade-up', 300, 0],
    ['.details-link', 'appear', 400, 0],
  ],
  detail: [
    ['.v3 > header', 'fade-down', 0, 0],
    ['.v3-aqi', 'fade-up', 0, 0],
    ['.v3-right', 'fade-up', 100, 0],
    ['.v3-weather', 'fade-up', 0, 0],
    ['.weather-card', 'fade-up', 0, 100],
  ],
  map: [
    ['.map-head .cal-brand', 'fade-down', 0, 0],
    ['.map-head .cal-actions', 'fade-down', 100, 0],
    ['.map-card', 'appear', 0, 0],
    ['.map-legend', 'fade-up', 200, 0],
  ],
} satisfies Record<string, Item[]>;

export type AosPage = keyof typeof AOS_PAGES;

export const AOS_SRC = '/js/aos.js';

/** สคริปต์ (ES5) ที่ต้องอยู่หลังเนื้อหาของหน้า: ใส่ data-aos ก่อนหน้าแสดงครั้งแรก และถอดออกถ้า AOS ไม่เริ่มทำงานใน 3 วินาที */
export function aosMark(page: AosPage): string {
  return (
    '(function(L){var d=document,w=window,i,j,e;' +
    "if(!d.querySelectorAll||(w.matchMedia&&w.matchMedia('(prefers-reduced-motion: reduce)').matches))return;" +
    "for(i=0;i<L.length;i++){e=d.querySelectorAll(L[i][0]);for(j=0;j<e.length;j++){e[j].setAttribute('data-aos',L[i][1]);e[j].setAttribute('data-aos-delay',L[i][2]+j*L[i][3]);}}" +
    "setTimeout(function(){if(w.__aosStarted)return;e=d.querySelectorAll('[data-aos]');for(j=0;j<e.length;j++)e[j].removeAttribute('data-aos');},3000);" +
    '})(' +
    JSON.stringify(AOS_PAGES[page]) +
    ');'
  );
}
