// ตรรกะหน้า signage เดิม (index.html) ที่แก้ DOM ตรงๆ — ย้ายมาเกือบตรงตัว
// startSignage() เรียกครั้งเดียวหลัง mount และคืนฟังก์ชัน cleanup
import { fetchAir, isConfig, stationSlug } from '../air-client';
import type { PublicConfig } from '../config/types';
import { applyTextZoomCompensation } from './text-zoom';
import { isVeryLight, isWhite } from '../color';
import { avgNoteFor } from '../avg-note';
import { setupAqiModal, setupModals, updateAqiModal } from './aqi-modal';
import { isPreview, listenPreview } from './preview';
import {
  AQI_LEVELS,
  RETRY_MS,
  getAqiLevelIndex,
  getTempColor,
  levelsFromConfig,
  nextDelay,
} from '../aqi-levels';

// แคชแยกตามสถานี (หน้า /s/<slug>) เพื่อไม่ให้ค่าของสถานีหนึ่งไปโผล่อีกสถานี
var CACHE_KEY = 'aqi-cache';
// ค่า AQI ล่าสุดที่แสดงอยู่ ใช้เปิดกล่องเกณฑ์ AQI ที่ระดับปัจจุบัน
var lastAqi = NaN;
// ระดับ AQI ที่ใช้อยู่: เริ่มจากค่าที่ bundle ไว้ แล้วแทนด้วยค่าจากหลังบ้านเมื่อ /api/air ส่ง config มา
var LEVELS = AQI_LEVELS;
var levelsKey = '';

// ค่า PM2.5 ที่แสดงคู่กับ AQI (ชุดเดียวกับหน้ารายละเอียด): ค่าเฉลี่ย 24 ชม. ณ 07:00 คงไว้ทั้งวัน
type Pm = { pm25?: unknown; pm25Avg24h?: unknown; pm25AvgAt?: unknown; avgNone?: unknown };
type Cached = { t: number; d: { aqi: number | string; temp: number | string; timestamp: string } & Pm; c?: PublicConfig };

// พรีวิวในหลังบ้าน: config ที่กำลังแก้ และค่า AQI ทดลอง ใช้แทนค่าจริงจนกว่าหน้าแม่จะส่งใหม่
var realCfg: PublicConfig | null = null;
var previewCfg: PublicConfig | null = null;
var previewAqi: number | null = null;
var lastReal: { aqi: number; temp: number; ts: string; pm?: Pm } | null = null;

// ใช้ config จากหลังบ้าน (ที่มากับ /api/air หรือแคช)
function applyConfig(cfg: PublicConfig | null | undefined) {
  if (cfg && isConfig(cfg)) realCfg = cfg;
  useConfig(previewCfg || realCfg);
}

// แสดงค่าที่ได้ (ถ้าพรีวิวตั้งค่า AQI ทดลองไว้ ใช้ค่านั้นแทน)
function show(aqi: number, temp: number, ts: string, pm?: Pm) {
  lastReal = { aqi: aqi, temp: temp, ts: ts, pm: pm };
  renderUI(previewAqi !== null ? previewAqi : aqi, temp, ts, pm);
}

// ตัวเลข PM2.5 เหมือนหน้ารายละเอียด: ใช้ค่าเฉลี่ย 24 ชม. ถ้าต้นทางไม่มี (avgNone) ใช้ค่าปัจจุบันที่ AQI คิดมาจากมัน
function pmText(pm?: Pm): string {
  if (!pm) return '--';
  var src = pm.avgNone === true && (pm.pm25Avg24h === undefined || pm.pm25Avg24h === null) && pm.pm25 !== undefined ? pm.pm25 : pm.pm25Avg24h;
  var n = Number(src);
  return src === null || src === undefined || src === '' || isNaN(n) ? '--' : n.toFixed(1);
}

// ดึงเฉพาะฟิลด์ PM2.5 จากข้อมูลที่ได้ (เก็บลงแคชด้วย)
function pickPm(d: Pm): Pm {
  return { pm25: d.pm25, pm25Avg24h: d.pm25Avg24h, pm25AvgAt: d.pm25AvgAt, avgNone: d.avgNone };
}

// ระดับ AQI (สี/ช่วง/ชื่อ) และชื่อสถานี
function useConfig(cfg: PublicConfig | null) {
  if (!cfg) return;
  var key = JSON.stringify(cfg.levels) + JSON.stringify(cfg.health || null);
  if (key !== levelsKey) {
    levelsKey = key;
    LEVELS = levelsFromConfig(cfg.levels);
    paintScale();
    updateAqiModal(cfg.levels, cfg.health);
  }
  var name = $('station-name');
  if (name && cfg.station && cfg.station.name) name.innerText = cfg.station.name;
}

function $(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}

function getThermometerIcon(color: string): string {
  return (
    '<svg viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible;">' +
    '<path d="M50 20 A10 10 0 0 1 60 30 V70 A20 20 0 1 1 40 70 V30 A10 10 0 0 1 50 20 Z" fill="none" stroke="' +
    color +
    '" stroke-width="6"/>' +
    '<circle cx="50" cy="80" r="8" fill="' +
    color +
    '"/>' +
    '<rect x="47" y="40" width="6" height="35" rx="3" fill="' +
    color +
    '"/>' +
    '</svg>'
  );
}

function getAqiIcon(color: string, type: string, ink?: string): string {
  var mouth = type === 'happy' ? 'M30 70 Q50 85 70 70' : 'M30 80 Q50 65 70 80';
  // สีสว่างมาก: ตา/ปากใช้สีเข้มของระดับ และมีขอบสีเข้ม จึงมองเห็นบนการ์ดที่อมสีเดียวกัน
  var light = !!ink && isVeryLight(color);
  var feat = light ? ink : 'white';
  var rim = light ? ' stroke="' + ink + '" stroke-width="3"' : '';
  return (
    '<svg viewBox="0 0 100 100" style="width:100%; height:100%;"><circle cx="50" cy="50" r="' + (light ? 47.5 : 48) + '" fill="' +
    color +
    '"' + rim + ' /><circle cx="33" cy="40" r="6" fill="' + feat + '" /><circle cx="67" cy="40" r="6" fill="' + feat + '" /><path d="' +
    mouth +
    '" stroke="' + feat + '" stroke-width="6" fill="none" stroke-linecap="round" /></svg>'
  );
}

// timestamp จาก API รูปแบบ "dd/mm/yyyy HH:MM:SS" (เวลาไทย) -> "อัปเดตล่าสุด dd/mm/yyyy HH:MM น."
function showUpdateTime(ts: string) {
  var m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)/.exec(ts || '');
  if (!m) {
    // ข้อมูลรายวัน (ไม่มีเวลา): แสดงเป็นวันที่
    if (/^\d\d\/\d\d\/\d{4}$/.test(ts || '')) $('current-time').innerText = 'อัปเดตล่าสุด ' + ts;
    return;
  }
  $('current-time').innerText = 'อัปเดตล่าสุด ' + m[1] + '/' + m[2] + '/' + m[3] + ' ' + m[4] + ' น.';
}

function readCache(): Cached | null {
  try {
    var c = JSON.parse(localStorage.getItem(cacheKey()) as string);
    if (c && typeof c.t === 'number' && c.d) return c as Cached;
  } catch (e) {
    /* ignore */
  }
  return null;
}

function cacheKey(): string {
  var slug = stationSlug();
  return slug ? CACHE_KEY + ':' + slug : CACHE_KEY;
}

function writeCache(d: Cached['d'], c: PublicConfig | null) {
  try {
    localStorage.setItem(cacheKey(), JSON.stringify(c ? { t: Date.now(), d: d, c: c } : { t: Date.now(), d: d }));
  } catch (e) {
    /* ignore */
  }
}

// แถบสเกลทุกช่วงกว้างเท่ากัน: ช่วงค่าอยู่ในแถบสี ตำแหน่งตัวชี้คิดแบบเส้นตรงภายในแต่ละช่วง
function buildAqiScale() {
  var scale = $('aqi-scale');
  // ปุ่ม i เปิดกล่องเกณฑ์ AQI (กล่องเดียวกับหน้ารายละเอียด)
  scale.innerHTML =
    '<div class="scale-bar" id="scale-bar"></div><div class="scale-marker" id="scale-marker"></div>' +
    '<button type="button" class="scale-info" id="scale-info" aria-label="เกณฑ์ดัชนีคุณภาพอากาศ" aria-haspopup="dialog" aria-controls="aqi-modal" aria-expanded="false">i</button>';
  paintScale();
}

// วาดช่องสีของแถบสเกลใหม่ (เรียกซ้ำได้เมื่อระดับ AQI ถูกแก้ในหลังบ้าน โดยไม่แตะปุ่ม i)
function paintScale() {
  var bar = document.getElementById('scale-bar');
  if (!bar) return;
  var html = '';
  for (var i = 0; i < LEVELS.length; i++) {
    var lv = LEVELS[i];
    html += '<div class="scale-seg" style="background:' + lv.color + (isVeryLight(lv.color) ? ';color:#7a4a12' : '') + '">' + lv.range + '</div>';
  }
  bar.innerHTML = html;
}

function updateAqiMarker(aqi: number) {
  var i = getAqiLevelIndex(aqi, LEVELS);
  var lo = i === 0 ? 0 : LEVELS[i - 1].max;
  var frac = Math.min(Math.max((aqi - lo) / (LEVELS[i].max - lo), 0), 1);
  var marker = $('scale-marker');
  var left = ((i + frac) / LEVELS.length) * 100 + '%';
  var ink = LEVELS[i].ink;
  function place() {
    marker.style.left = left;
    marker.style.borderColor = ink;
  }
  if (marker.getAttribute('data-placed')) {
    place();
    return;
  }
  // ครั้งแรก: ตัวชี้เพิ่งถูกสร้างที่ 0 ถ้าตั้งค่าทันที (เช่นค่าจากแคช) เบราว์เซอร์จะไม่มีจุดเริ่มให้ transition
  // จึงบังคับคำนวณสไตล์ที่ 0 ก่อน แล้วค่อยเลื่อนหลังหน้าแสดงผลแล้ว ให้เห็นอนิเมชันเลื่อนจากซ้ายไปยังค่าจริง
  marker.setAttribute('data-placed', '1');
  void marker.offsetWidth;
  setTimeout(place, 300);
}

function renderUI(aqi: number, temp: number, ts: string, pm?: Pm) {
  if (isNaN(aqi)) return;
  lastAqi = aqi;
  showUpdateTime(ts);
  var level = LEVELS[getAqiLevelIndex(aqi, LEVELS)];
  var color = level.color;
  var text = level.text;
  var type = level.type;
  var textOnColor = level.textOnColor;
  updateAqiMarker(aqi);

  // อัปเดต UI
  var aqiVal = $('aqi-value');
  var tempVal = $('temp-value');
  var statusTxt = $('status-text-large');
  var pmVal = $('pm25-value');
  var noteTxt = $('aqi-note');

  aqiVal.innerText = String(aqi);
  // สีอ่อน (เหลือง/ฟ้า) ใช้สีเข้มของระดับนั้นเพื่อให้อ่านบนพื้นขาวได้
  aqiVal.style.color = level.ink;
  pmVal.innerText = pmText(pm);
  pmVal.style.color = level.ink;
  noteTxt.innerText = avgNoteFor(ts, pm && pm.pm25AvgAt, !!pm && pm.avgNone === true);
  tempVal.innerText = isNaN(temp) ? '--°C' : temp.toFixed(1) + '°C';
  var tempColor = getTempColor(temp);
  tempVal.style.color = tempColor;

  // ใช้ backgroundColor (ไม่ทับ background-image แสงกระจกใน CSS) และส่งสีระดับให้แสงพื้นหลังด้านบน
  $('bottom-bar').style.backgroundColor = color;
  document.documentElement.style.setProperty('--tier', color);
  document.documentElement.style.setProperty('--tier-ink', level.ink);

  statusTxt.innerText = text;
  // พื้นสีอ่อน: ใช้สีเข้มอมสีระดับ (--tier-text ใน CSS) แทนดำล้วน ไม่ให้เด่นเกินการ์ด
  statusTxt.style.color = isWhite(textOnColor) ? '#fff' : 'var(--tier-text, ' + textOnColor + ')';
  // บรรทัดสถานี/เวลาอัปเดต: สีเดียวกับข้อความสถานะ (เดิมขาวตายตัว อ่านไม่ออกบนพื้นเหลือง/ฟ้า)
  var footer = document.querySelector('.footer-info') as HTMLElement | null;
  if (footer) footer.style.color = isWhite(textOnColor) ? '#fff' : 'var(--tier-text, ' + textOnColor + ')';

  $('status-icon').innerHTML = getAqiIcon(color, type, level.ink);
  $('weather-icon-box').innerHTML = getThermometerIcon(tempColor);
  var labels = document.querySelectorAll('.aqi-label');
  for (var li = 0; li < labels.length; li++) (labels[li] as HTMLElement).style.color = level.ink;
}

export function startSignage(): () => void {
  var stopped = false;
  var refreshTimer: ReturnType<typeof setTimeout> | undefined;
  var reloadTimer: ReturnType<typeof setInterval> | undefined;

  applyTextZoomCompensation();

  // done(ok) ถูกเรียกเมื่อดึงสำเร็จ หรือดึงไม่สำเร็จ
  function fetchAirData(done: (ok: boolean) => void) {
    fetchAir(function (d, cfg) {
      if (stopped) return;
      if (!d) {
        done(false);
        return;
      }
      applyConfig(cfg);
      var pm = pickPm(d as Pm);
      show(Number(d.aqi), Number(d.temp), d.timestamp, pm);
      if (!isPreview()) writeCache({ aqi: d.aqi, temp: d.temp, timestamp: d.timestamp, pm25: pm.pm25, pm25Avg24h: pm.pm25Avg24h, pm25AvgAt: pm.pm25AvgAt, avgNone: pm.avgNone }, cfg);
      done(true);
    });
  }

  // แคชใน localStorage: ถ้ายังสดใช้ค่าในแคชเลย ไม่ยิง API แล้วนัดเช็คใหม่ตอนแคชหมดอายุ
  function refresh() {
    if (stopped) return;
    var c = readCache();
    // แคชจากเวอร์ชันก่อนที่ยังไม่เก็บค่า PM2.5: ข้ามไปดึงใหม่ครั้งเดียว
    if (c && !('pm25' in c.d) && !('pm25Avg24h' in c.d)) c = null;
    var age = c ? Date.now() - c.t : Infinity;
    var wait = c ? nextDelay(c.d.timestamp) : 0;
    if (c && age >= 0 && age < wait) {
      applyConfig(c.c);
      show(Number(c.d.aqi), Number(c.d.temp), c.d.timestamp, pickPm(c.d));
      refreshTimer = setTimeout(refresh, wait - age + 1000);
    } else {
      fetchAirData(function (ok) {
        var fresh = ok && readCache();
        refreshTimer = setTimeout(refresh, fresh ? nextDelay(fresh.d.timestamp) : RETRY_MS);
      });
    }
  }

  var cleanups: Array<() => void> = [];
  function on(el: EventTarget, type: string, fn: EventListener) {
    el.addEventListener(type, fn);
    cleanups.push(function () {
      el.removeEventListener(type, fn);
    });
  }

  buildAqiScale();
  setupAqiModal(on, setupModals(on), $('scale-info'), function () {
    return lastAqi;
  });
  listenPreview(on, function (cfg, aqi) {
    previewCfg = cfg;
    previewAqi = aqi;
    applyConfig(null);
    // ยังไม่มีข้อมูลจริง (ต้นทางล่ม) แต่เลือกค่า AQI ทดลองไว้: แสดงค่านั้นได้เลย
    var r = lastReal || { aqi: NaN, temp: NaN, ts: '' };
    show(r.aqi, r.temp, r.ts, r.pm);
    lastReal = r.ts || !isNaN(r.aqi) ? r : null;
  });
  refresh();
  // โหลดหน้าใหม่ทุกชั่วโมงเพื่อรับโค้ดเวอร์ชันล่าสุด (?t= กันแคช)
  reloadTimer = setInterval(function () {
    location.replace(location.pathname + '?t=' + Date.now());
  }, 3600000);

  return function cleanup() {
    stopped = true;
    for (var i = 0; i < cleanups.length; i++) cleanups[i]();
    if (refreshTimer) clearTimeout(refreshTimer);
    if (reloadTimer) clearInterval(reloadTimer);
  };
}