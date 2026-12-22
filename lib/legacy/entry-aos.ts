// เริ่ม AOS แล้วถอด data-aos ออกเมื่อเอฟเฟกต์ของแต่ละชิ้นจบ (ดู lib/aos.ts)
// ถ้าคาไว้ CSS ของ AOS จะทับ transform / transition เดิมของการ์ด และถ้าสคริปต์อื่นเปลี่ยน class ชิ้นนั้นจะหายไปจากหน้า
import AOS from 'aos';

var DONE_MS = 1500; // หน่วงมากสุด 400 + เล่น 700 + เผื่อ

AOS.init({ once: true, duration: 700, easing: 'ease-out-cubic', offset: 0, disableMutationObserver: true });
(window as unknown as { __aosStarted?: boolean }).__aosStarted = true;

var timer = setInterval(function () {
  var list = document.querySelectorAll('[data-aos]');
  if (!list.length) clearInterval(timer);
  var now = new Date().getTime();
  for (var i = 0; i < list.length; i++) {
    var el = list[i] as Element & { aosAt?: number };
    var shown = / aos-animate /.test(' ' + el.className + ' ');
    if (shown && !el.aosAt) el.aosAt = now;
    else if (el.aosAt && (!shown || now - el.aosAt > DONE_MS)) {
      el.removeAttribute('data-aos');
      el.removeAttribute('data-aos-delay');
    }
  }
}, 250);
