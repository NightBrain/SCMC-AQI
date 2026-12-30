// ข้อความสถานะตัวใหญ่ใต้การ์ด: ย่อ/แบ่งบรรทัดให้อยู่ในกรอบของมัน (ความสูงใน signage.css) ไม่ทับบรรทัดชื่อสถานี
// ข้อความแก้ได้ในหลังบ้าน จึงวัดขนาดจริงทุกครั้ง ไม่ผูกกับข้อความใด
import { pickLines, scaleFor, type Size } from '../status-lines';

export function fitStatus(el: HTMLElement, text: string) {
  var footer = document.querySelector('.footer-info') as HTMLElement | null;
  var link = document.querySelector('.details-link') as HTMLElement | null;
  var span = document.createElement('span');
  span.className = 'status-fit';
  el.innerHTML = '';
  el.appendChild(span);

  var cs = getComputedStyle(el);
  // offset/client ไม่นับ transform จึงวัดได้ถูกระหว่างอนิเมชันเปิดหน้า (AOS)
  // กรอบสูง 0 = ได้ CSS รุ่นก่อน (HTML ที่ค้างในแคชตอน deploy): ใช้แค่ระยะถึงบรรทัดชื่อสถานี
  var gap = footer ? footer.offsetTop - el.offsetTop : 0;
  var h = el.clientHeight && gap > 0 ? Math.min(el.clientHeight, gap) : el.clientHeight || gap;
  // +1: ค่าที่วัดถูกปัดเป็นจำนวนเต็ม
  var box: Size = { w: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1, h: h + 1 };

  function size(): Size {
    return { w: span.offsetWidth, h: span.offsetHeight };
  }
  function draw(lines: string[]) {
    span.className = lines.length > 1 ? 'status-fit is-lines' : 'status-fit';
    span.innerHTML = '';
    for (var i = 0; i < lines.length; i++) {
      if (i) span.appendChild(document.createElement('br'));
      span.appendChild(document.createTextNode(lines[i]));
    }
  }

  var fit = pickLines(text, box, function (lines) {
    draw(lines);
    return size();
  });

  function setScale(s: number) {
    // % ของขนาดใน CSS จึงใช้ได้กับทั้ง vh, --u และการชดเชย --tz
    span.style.fontSize = s * 100 + '%';
  }
  // แนวนอน: ปุ่มลูกศรมุมขวาล่างสูงกว่าบรรทัดชื่อสถานี ข้อความที่กว้างเกือบเต็มจอจึงชนได้
  function hitsLink(): boolean {
    if (!link) return false;
    // ตำแหน่งของ span นับจาก el (el เป็น position: absolute); +2 เผื่อค่าที่ปัดเศษ
    var x = el.offsetLeft + span.offsetLeft;
    var y = el.offsetTop + span.offsetTop;
    return x + span.offsetWidth > link.offsetLeft && x < link.offsetLeft + link.offsetWidth && y + span.offsetHeight + 2 > link.offsetTop;
  }

  // ข้อความยาวที่ไม่มีจุดแบ่งดี ๆ จะเล็กมาก: ให้เบราว์เซอร์ตัดบรรทัดเอง แล้วย่อจนพอดีความสูง
  if (fit.scale < 0.6) {
    draw([text]);
    span.className = 'status-fit is-lines is-wrap';
    for (var s = 1; s > fit.scale * 1.2; s -= 0.04) {
      setScale(s);
      if (scaleFor(box, size()) === 1 && !hitsLink()) return;
    }
  }
  draw(fit.lines);
  setScale(fit.scale);
  for (var k = fit.scale - 0.02; k > 0.2 && hitsLink(); k -= 0.02) setScale(k);
}
