// กล่อง popup (คลาส .aqi-modal) และกล่องเกณฑ์ AQI ใช้ร่วมกันทั้งหน้าแรก (signage) และหน้ารายละเอียด (/detail)
// เขียนแบบ ES5 (วนลูปด้วย for, ใช้ keyCode สำรอง) เพราะหน้า signage ต้องทำงานบนเบราว์เซอร์/จอรุ่นเก่า

export type On = (el: EventTarget, type: string, fn: EventListener) => void;

export interface ModalController {
  open: (modal: HTMLElement, trigger: HTMLElement) => void;
  close: () => void;
}

function toggleClass(el: Element, name: string, force: boolean) {
  if (force) el.classList.add(name);
  else el.classList.remove(name);
}

// เปิดได้ทีละกล่อง: ปิดด้วยปุ่ม/พื้นหลังที่มี data-close หรือกด Esc แล้วคืนโฟกัสให้ปุ่มที่เปิด
export function setupModals(on: On): ModalController {
  var openedModal: HTMLElement | null = null;
  var openedBy: HTMLElement | null = null;

  function close() {
    if (!openedModal) return;
    openedModal.hidden = true;
    openedModal = null;
    document.documentElement.classList.remove('modal-open');
    if (openedBy) {
      openedBy.setAttribute('aria-expanded', 'false');
      openedBy.focus();
      openedBy = null;
    }
  }

  function open(modal: HTMLElement, trigger: HTMLElement) {
    if (openedModal) close();
    openedModal = modal;
    openedBy = trigger;
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    trigger.setAttribute('aria-expanded', 'true');
    var box = modal.querySelector('.aqi-modal-box') as HTMLElement | null;
    if (box) box.focus();
  }

  var closers = document.querySelectorAll('.aqi-modal [data-close]');
  for (var i = 0; i < closers.length; i++) on(closers[i], 'click', close);
  on(document, 'keydown', function (e) {
    var k = e as KeyboardEvent;
    if (k.key === 'Escape' || k.key === 'Esc' || k.keyCode === 27) close();
  });

  return { open: open, close: close };
}

// กล่องเกณฑ์ AQI: เปิดมาที่ระดับของค่า AQI ปัจจุบัน (getAqi) เลือกระดับอื่นได้ด้วยแท็บหรือปุ่มลูกศร
export function setupAqiModal(on: On, modals: ModalController, trigger: HTMLElement | null, getAqi: () => number) {
  var modal = document.getElementById('aqi-modal');
  if (!modal || !trigger) return;
  var aqiModal = modal;
  var tabs = aqiModal.querySelectorAll('.aqi-tab');
  var levels = aqiModal.querySelectorAll('.aqi-level');
  var n = tabs.length;

  function selectLevel(idx: number) {
    for (var i = 0; i < n; i++) {
      tabs[i].setAttribute('aria-selected', i === idx ? 'true' : 'false');
      tabs[i].setAttribute('tabindex', i === idx ? '0' : '-1');
    }
    for (var j = 0; j < levels.length; j++) toggleClass(levels[j], 'is-active', j === idx);
  }

  function openInfo() {
    var aqi = getAqi();
    var cur = -1;
    for (var i = 0; i < levels.length; i++) {
      var hit = cur < 0 && !isNaN(aqi) && aqi <= Number(levels[i].getAttribute('data-max'));
      if (hit) cur = i;
      toggleClass(levels[i], 'is-current', hit);
    }
    selectLevel(cur < 0 ? 0 : cur);
    modals.open(aqiModal, trigger as HTMLElement);
  }

  trigger.setAttribute('aria-expanded', 'false');
  on(trigger, 'click', function (e) {
    e.stopPropagation();
    openInfo();
  });

  function bindTab(tab: Element) {
    on(tab, 'click', function () {
      selectLevel(Number(tab.getAttribute('data-level')));
    });
    on(tab, 'keydown', function (e) {
      var k = e as KeyboardEvent;
      var right = k.key === 'ArrowRight' || k.keyCode === 39;
      var left = k.key === 'ArrowLeft' || k.keyCode === 37;
      if (!right && !left) return;
      var next = (Number(tab.getAttribute('data-level')) + (right ? 1 : n - 1)) % n;
      selectLevel(next);
      (tabs[next] as HTMLElement).focus();
    });
  }
  for (var t = 0; t < n; t++) bindTab(tabs[t]);
}
