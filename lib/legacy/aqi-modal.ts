// กล่อง popup (คลาส .aqi-modal) และกล่องเกณฑ์ AQI ใช้ร่วมกันทั้งหน้าแรก (signage) และหน้ารายละเอียด (/detail)
// เขียนแบบ ES5 (วนลูปด้วย for, ใช้ keyCode สำรอง) เพราะหน้า signage ต้องทำงานบนเบราว์เซอร์/จอรุ่นเก่า

import type { LevelConfig, LevelHealth } from '../config/types';
import { levelInner, levelMax, levelStyle, modalRanges, OFFICIAL_HEALTH, tabInner } from '../aqi-modal-content';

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

  // ปิดแบบมีเอฟเฟกต์: ใส่ .is-closing ให้เล่นอนิเมชันออก (CSS) แล้วค่อยซ่อนจริงหลังจบ
  // (ใช้ตัวจับเวลาแทน animationend เพราะเบราว์เซอร์เก่า/คนปิดอนิเมชันจะไม่ยิง event นี้)
  var CLOSE_MS = 200;
  var closingModal: HTMLElement | null = null;
  var closeTimer: number | null = null;

  function finishClose() {
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (closingModal) {
      closingModal.hidden = true;
      closingModal.classList.remove('is-closing');
      closingModal = null;
    }
  }

  function reducedMotion(): boolean {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function close() {
    if (!openedModal) return;
    finishClose();
    var m = openedModal;
    openedModal = null;
    if (reducedMotion()) {
      m.hidden = true;
    } else {
      closingModal = m;
      m.classList.add('is-closing');
      closeTimer = window.setTimeout(finishClose, CLOSE_MS);
    }
    document.documentElement.classList.remove('modal-open');
    if (openedBy) {
      openedBy.setAttribute('aria-expanded', 'false');
      openedBy.focus({ preventScroll: true }); // ปิดแล้วหน้าอยู่ที่เดิม แม้ปุ่มอยู่ชิดหัวเว็บหรือแถบล่างที่ตรึงไว้
      openedBy = null;
    }
  }

  function open(modal: HTMLElement, trigger: HTMLElement) {
    if (openedModal) close();
    finishClose(); // อนิเมชันปิดของกล่องก่อนหน้ายังค้างอยู่: จบทันทีก่อนเปิดกล่องใหม่
    openedModal = modal;
    openedBy = trigger;
    // กล่องเป็น position: fixed แต่ถ้าอยู่ในการ์ดที่มี backdrop-filter (กระจกฝ้า) Safari/iOS จะใช้การ์ดนั้นเป็นกรอบแทนจอ
    // popup เลยโผล่ติดอยู่ในการ์ด จึงย้ายไปไว้ใต้ <body> ก่อนเปิดเสมอ
    if (modal.parentNode !== document.body) document.body.appendChild(modal);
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

// หาแท็บที่ถูกคลิก (เดินขึ้นหา .aqi-tab เอง เพราะเบราว์เซอร์เก่าไม่มี Element.closest)
function tabOf(el: EventTarget | null, root: Element): Element | null {
  var n = el as Element | null;
  while (n && n !== root) {
    if (n.classList && n.classList.contains('aqi-tab')) return n;
    n = n.parentNode as Element | null;
  }
  return null;
}

// กล่องเกณฑ์ AQI: เปิดมาที่ระดับของค่า AQI ปัจจุบัน (getAqi) เลือกระดับอื่นได้ด้วยแท็บหรือปุ่มลูกศร
// ผูก event ที่ตัวกล่อง (ไม่ใช่ทีละแท็บ) จำนวนระดับจึงเปลี่ยนได้เมื่อหลังบ้านเพิ่ม/ลบระดับ
export function setupAqiModal(on: On, modals: ModalController, trigger: HTMLElement | null, getAqi: () => number) {
  var modal = document.getElementById('aqi-modal');
  if (!modal || !trigger) return;
  var aqiModal = modal;

  function tabs() {
    return aqiModal.querySelectorAll('.aqi-tab');
  }

  function selectLevel(idx: number) {
    var t = tabs();
    var levels = aqiModal.querySelectorAll('.aqi-level');
    for (var i = 0; i < t.length; i++) {
      t[i].setAttribute('aria-selected', i === idx ? 'true' : 'false');
      t[i].setAttribute('tabindex', i === idx ? '0' : '-1');
    }
    for (var j = 0; j < levels.length; j++) toggleClass(levels[j], 'is-active', j === idx);
  }

  function openInfo() {
    var aqi = getAqi();
    var levels = aqiModal.querySelectorAll('.aqi-level');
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

  on(aqiModal, 'click', function (e) {
    var tab = tabOf(e.target, aqiModal);
    if (tab) selectLevel(Number(tab.getAttribute('data-level')));
  });
  on(aqiModal, 'keydown', function (e) {
    var tab = tabOf(e.target, aqiModal);
    if (!tab) return;
    var k = e as KeyboardEvent;
    var right = k.key === 'ArrowRight' || k.keyCode === 39;
    var left = k.key === 'ArrowLeft' || k.keyCode === 37;
    if (!right && !left) return;
    var n = tabs().length;
    var next = (Number(tab.getAttribute('data-level')) + (right ? 1 : n - 1)) % n;
    selectLevel(next);
    (tabs()[next] as HTMLElement).focus();
  });
}

// เขียนเนื้อหากล่องเกณฑ์ AQI ใหม่ตามค่าจากหลังบ้าน
// จำนวนระดับเท่าเดิม: แก้ในที่ (คงระดับที่เลือกไว้) / จำนวนเปลี่ยน: สร้างแท็บและรายการใหม่ทั้งชุด
export function updateAqiModal(levels: LevelConfig[], health: LevelHealth[] | undefined) {
  var modal = document.getElementById('aqi-modal');
  if (!modal) return;
  var h = health && health.length === levels.length ? health : OFFICIAL_HEALTH;
  var ranges = modalRanges(levels);
  var tabBox = modal.querySelector('.aqi-tabs') as HTMLElement | null;
  var list = modal.querySelector('.aqi-levels') as HTMLElement | null;
  if (!tabBox || !list) return;
  var tabs = modal.querySelectorAll('.aqi-tab');
  var items = modal.querySelectorAll('.aqi-level');
  var i: number;
  if (tabs.length !== levels.length || items.length !== levels.length) {
    var active = 0;
    for (i = 0; i < items.length; i++) if (items[i].classList.contains('is-active')) active = i;
    active = Math.min(active, levels.length - 1);
    var tabHtml = '';
    var listHtml = '';
    for (i = 0; i < levels.length; i++) {
      tabHtml += '<button type="button" class="aqi-tab" role="tab" data-level="' + i + '" style="' + levelStyle(levels[i]) + '"'
        + ' aria-selected="' + (i === active ? 'true' : 'false') + '" tabindex="' + (i === active ? '0' : '-1') + '">' + tabInner(levels[i], ranges[i]) + '</button>';
      listHtml += '<li class="aqi-level' + (i === active ? ' is-active' : '') + '" role="tabpanel" data-max="' + levelMax(levels, i) + '" style="' + levelStyle(levels[i]) + '">'
        + levelInner(levels[i], h[i], i, ranges[i]) + '</li>';
    }
    tabBox.innerHTML = tabHtml;
    list.innerHTML = listHtml;
    tabBox.style.setProperty('--n', String(levels.length));
    return;
  }
  for (i = 0; i < levels.length; i++) {
    tabs[i].setAttribute('style', levelStyle(levels[i]));
    tabs[i].innerHTML = tabInner(levels[i], ranges[i]);
    items[i].setAttribute('style', levelStyle(levels[i]));
    items[i].setAttribute('data-max', String(levelMax(levels, i)));
    items[i].innerHTML = levelInner(levels[i], h[i], i, ranges[i]);
  }
}
