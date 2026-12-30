// ตรรกะหน้า /detail เดิม (v2/index.html) ที่แก้ DOM ตรงๆ — ย้ายมาเกือบตรงตัว
// startDashboard() เรียกครั้งเดียวหลัง mount และคืนฟังก์ชัน cleanup
/* eslint-disable @typescript-eslint/no-explicit-any */
import { fetchAir, isConfig, stationSlug } from '../air-client';
import type { PublicConfig } from '../config/types';
import { TIERS, allZeroSeries, buildTiers, getPollutantStatus, getTier, humStatus, pm10Slot, tempStatus, type PollutantType, type Tier, type WeatherLevel } from '../tiers';
import { applyTextZoomCompensation } from './text-zoom';
import { METRIC_INFO } from './metric-info';
import { setupAqiModal, setupModals, updateAqiModal } from './aqi-modal';
import { isPreview, listenPreview } from './preview';
import { setupStationPicker } from './station-picker';
import { actionsInner, DEFAULT_TOPICS } from '../advice-topics';
import { isLightLevel, outlineFor } from '../color';
import { chartSeries, segments } from '../chart-series';

function $(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}
function $q(sel: string): HTMLElement {
  return document.querySelector(sel) as HTMLElement;
}
function $qa(sel: string): NodeListOf<HTMLElement> {
  return document.querySelectorAll<HTMLElement>(sel);
}

export function startDashboard(): () => void {
  var stopped = false;
  // แคชแยกตามสถานี (หน้า /s/<slug>/detail)
  var CACHE_KEY = 'aqi-v2-cache' + (stationSlug() ? ':' + stationSlug() : '');
  // ระดับ AQI + คำแนะนำที่ใช้อยู่: ค่าที่ bundle ไว้ จนกว่า /api/air จะส่ง config จากหลังบ้านมา
  var tiers: Tier[] | undefined;
  // พรีวิวในหลังบ้าน: config ที่กำลังแก้ และค่า AQI ทดลอง ใช้แทนค่าจริงจนกว่าหน้าแม่จะส่งใหม่
  var realCfg: PublicConfig | null = null;
  var previewCfg: PublicConfig | null = null;
  var previewAqi: number | null = null;
  var lastReal: any = null;
  var modalKey = '';
  var topicsKey = '';
  function applyConfig(cfg: PublicConfig | null | undefined) {
      if (cfg && isConfig(cfg)) realCfg = cfg;
      useConfig(previewCfg || realCfg);
  }
  // แสดงข้อมูล (ถ้าพรีวิวตั้งค่า AQI ทดลองไว้ ใช้ค่านั้นแทน)
  function show(d: any) {
      lastReal = d;
      if (previewAqi === null) { render(d); return; }
      var copy: any = {};
      for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) copy[k] = d[k];
      copy.aqi = previewAqi;
      render(copy);
  }
  function useConfig(cfg: PublicConfig | null) {
      if (!cfg) return;
      var topics = cfg.topics && cfg.topics.length ? cfg.topics : DEFAULT_TOPICS;
      tiers = buildTiers(cfg.levels, cfg.advice, topics);
      // หัวข้อคำแนะนำเปลี่ยน (ชื่อ/ไอคอน/จำนวน): สร้างแถบใต้การ์ด AQI ใหม่ แล้ว render เติมข้อความ
      var tk = JSON.stringify(topics);
      if (tk !== topicsKey) {
          topicsKey = tk;
          var bar = $q('.hero-actions');
          if (bar) {
              bar.innerHTML = actionsInner(topics);
              bar.style.setProperty('--n', String(topics.length));
          }
          if (currentData) render(currentData);
      }
      var key = JSON.stringify(cfg.levels) + JSON.stringify(cfg.health || null);
      if (key !== modalKey) {
          modalKey = key;
          updateAqiModal(cfg.levels, cfg.health);
      }
      var name = document.getElementById('station-name');
      if (name && cfg.station && cfg.station.name) name.innerText = cfg.station.name;
  }
  var CACHE_TTL = 10 * 60 * 1000;
  var currentData: any = null;
  var currentMetric = 'pm25';
  // ค่าที่กดดูกราฟได้ (ชื่อ/หน่วย/ทศนิยม ใช้กับป้ายบนกราฟและ tooltip)
  var METRICS: Record<string, { name: string; unit: string; dec: number }> = {
      pm25: { name: 'PM2.5', unit: 'µg/m³', dec: 1 },
      pm10: { name: 'PM10', unit: 'µg/m³', dec: 1 },
      o3: { name: 'O₃', unit: 'ppb', dec: 1 },
      co: { name: 'CO', unit: 'ppm', dec: 2 },
      no2: { name: 'NO₂', unit: 'ppb', dec: 1 },
      so2: { name: 'SO₂', unit: 'ppb', dec: 1 },
      temp: { name: 'อุณหภูมิ', unit: '°C', dec: 1 },
      hum: { name: 'ความชื้น', unit: '%', dec: 0 },
      wind_speed: { name: 'แรงลม', unit: 'm/s', dec: 2 },
      press: { name: 'ความกดอากาศ', unit: 'hPa', dec: 1 },
  };
  var lastChartSize = '';

  function render(data: any) {
      if (!data) return;
      currentData = data;
      var aqi = Number(data.aqi);
      var tier = getTier(aqi, tiers);

      document.documentElement.style.setProperty('--theme-color', tier.color);
      document.documentElement.style.setProperty('--theme-text-light', tier.light);
      document.documentElement.style.setProperty('--theme-on', tier.onColor);
      // ไอคอนใช้สีระดับตรง ๆ มีเส้นขอบตามระดับ (--theme-line ใน detail.css)
      document.documentElement.style.setProperty('--theme-line', outlineFor(tier.color));
      // ตัวเลข AQI / PM2.5 เฉลี่ย ใช้สีระดับตรง ๆ (ชุดเดียวกับการ์ดค่ารายชั่วโมง) มีเส้นขอบตามระดับ
      setNumColor($q('.hero-nums'), tier.color, outlineFor(tier.color));
      // ทาสีชุดแรกเสร็จแล้วค่อยเปิด transition (ก่อนหน้านี้ปิดไว้ ไม่ให้ตัวเลข/พื้นหลังค่อย ๆ เปลี่ยนจากสีฟ้าเริ่มต้นตอนเปิดหน้า)
      if (!document.documentElement.classList.contains('theme-ready')) {
          requestAnimationFrame(function () {
              requestAnimationFrame(function () { document.documentElement.classList.add('theme-ready'); });
          });
      }

      // Left Hero
      $('val-aqi').innerText = isNaN(aqi) ? "--" : String(aqi);
      // ต้นทางที่ไม่มีค่าเฉลี่ย 24 ชม. (avgNone) ใช้ PM2.5 ปัจจุบันแทน ซึ่งเป็นค่าที่ AQI คิดมาจาก
      var avgSrc = data.avgNone === true && (data.pm25Avg24h === undefined || data.pm25Avg24h === null) && data.pm25 !== undefined ? data.pm25 : data.pm25Avg24h;
      var pmAvg = Number(avgSrc);
      $('val-pm25avg').innerText = (avgSrc === null || avgSrc === undefined || avgSrc === '' || isNaN(pmAvg)) ? '--' : pmAvg.toFixed(1);
      // เลข AQI กับ PM2.5 เฉลี่ยวางคู่กันขนาดเท่ากัน ช่องละครึ่งเท่ากัน: ประมาณความกว้างรวม (หน่วย em) จากเลขที่ยาวกว่า ให้ CSS ย่อขยายพอดีการ์ด
      var numEm = function (s: string) { return s.replace(/[^.]/g, '').length * 0.3 + s.replace(/\./g, '').length * 0.57; };
      $q('.hero-center').style.setProperty('--num-em', (2 * Math.max(numEm($('val-aqi').innerText), numEm($('val-pm25avg').innerText)) + 0.4).toFixed(2));
      // ความกว้างจริงของเลขที่ยาวกว่า (หน่วย em) วัดจากฟอนต์ตัวเลข: 1 แคบ 0 กว้าง จุดแคบมาก (+ระยะห่างตัวอักษร 0.01em)
      // CSS ของหน้า v3 ใช้ค่านี้ขยายตัวเลขให้เต็มช่องครึ่งการ์ดพอดี
      var digitEm = function (s: string) {
          var w = 0;
          for (var ci = 0; ci < s.length; ci++) { var ch = s.charAt(ci); w += (ch === '1' ? 0.4 : ch === '.' ? 0.19 : ch === '0' ? 0.71 : 0.64) + 0.01; }
          return w;
      };
      $q('.hero-center').style.setProperty('--num-w', Math.max(1.3, digitEm($('val-aqi').innerText), digitEm($('val-pm25avg').innerText)).toFixed(3));
      $('hero-status-pill').innerText = tier.text;
      fitStatus();
      // สีข้อความสถานะใช้ --theme-text (ปรับให้อ่านง่ายตามธีม)
      $('hero-mascot').innerHTML = tier.face;

      var acts = $qa('.hero-actions .act-right');
      for (var ai = 0; ai < acts.length; ai++) acts[ai].innerText = tier.advice[ai] || '--';


      // Pollutants
      updateCard('pm25', data.pm25);
      updateCard('o3', data.o3);
      updateCard('co', data.co);
      updateCard('no2', data.no2);
      updateCard('so2', data.so2);
      updateCard('pm10', data.pm10);
      placePm10(data);

      // Weather
      var temp = Number(data.temp);
      $('val-temp').innerText = isNaN(temp) ? '--' : temp.toFixed(1);
      var ts = tempStatus(data.temp);
      setCardColor('temp', ts);

      var hum = Number(data.hum);
      $('val-hum').innerText = isNaN(hum) ? '--' : String(Math.round(hum));
      var hs = humStatus(data.hum);
      setCardColor('hum', hs);

      var ws = (data.wind_speed !== undefined && data.wind_speed !== '-') ? data.wind_speed : data.ws;
      var wsNum = Number(ws);
      $('val-wind').innerText = isNaN(wsNum) ? '--' : wsNum.toFixed(2);
      setFixedColor('wind_speed', !isNaN(wsNum));

      var press = Number(data.press || data.pressure);
      $('val-press').innerText = isNaN(press) ? '--' : String(Math.round(press));
      setFixedColor('press', !isNaN(press));

      placeWeather(data);
      fitWeatherValues();

      // timestamp จาก API รูปแบบ "dd/mm/yyyy HH:MM:SS" (เวลาไทย) -> "อัปเดตล่าสุด dd/mm/yyyy HH:MM น."
      var tm = null;
      if (data.timestamp) {
          tm = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)/.exec(data.timestamp);
          $('txt-updated').innerText = tm
              ? 'อัปเดตล่าสุด ' + tm[1] + '/' + tm[2] + '/' + tm[3] + ' ' + tm[4] + ' น.'
              : 'อัปเดตล่าสุด ' + data.timestamp;
      }

      // ค่าเฉลี่ย 24 ชม. เลื่อนไปทุกชั่วโมง นับถึงเวลาของข้อมูลล่าสุด (air4thai บอกมาใน pm25AvgAt, CMU ใช้เวลาจาก timestamp)
      var avgAt = /^\d\d:\d\d$/.test(String(data.pm25AvgAt)) ? String(data.pm25AvgAt) : (tm ? tm[4] : '');
      if (avgAt) {
          var avgNote = $q('.hero-note');
          if (avgNote) {
              var held = data.avgNone === true && /^\d\d:\d\d$/.test(String(data.pm25AvgAt));
              avgNote.innerHTML = '<i class="fa-solid fa-circle-info"></i> ' + (held
                  ? 'ค่า ณ เวลา ' + avgAt + ' น. คงไว้ทั้งวัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)'
                  : data.avgNone === true
                      ? 'ค่าปัจจุบัน ณ เวลา ' + avgAt + ' น. (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)'
                      : 'ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา ' + avgAt + ' น.');
          }
      }

      // ข้อมูลรายวัน (timestamp ไม่มีเวลา เช่น air4thai): คำบรรยายที่ markup เขียนไว้สำหรับข้อมูลรายชั่วโมงต้องเปลี่ยนให้ตรง
      if (/^\d\d\/\d\d\/\d{4}$/.test(String(data.timestamp || ''))) {
          var heroNote = $q('.hero-note');
          if (heroNote) heroNote.innerHTML = '<i class="fa-solid fa-circle-info"></i> ค่าเฉลี่ยรายวัน (24 ชม.)';
          var trendTitle = $q('.trend-title');
          if (trendTitle) trendTitle.innerHTML = '<i class="fa-solid fa-chart-line trend-icon"></i> ค่าที่วัดได้รายวันที่ผ่านมา';
          $qa('.section-note').forEach(function (n) { n.innerText = 'ค่ารายวัน'; });
      }

      // สีกราฟตามสีการ์ดที่เลือก (สีการ์ดเปลี่ยนตามระดับค่า)
      $q('.trend-panel').style.setProperty('--trend-c', metricColor());
      renderChart();
  }

  // สภาพอากาศ: วัดความกว้าง "ตัวเลข + หน่วย" ที่ยาวที่สุด แล้วใช้ขนาดเดียวกันทุกการ์ด
  function fitWeatherValues() {
      var grid = $q('.weather-grid');
      if (!grid) return;
      if (!_fitCtx) _fitCtx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      var maxEm = 2;
      grid.querySelectorAll('.weather-val-box').forEach(function (box) {
          var parts = box.querySelectorAll('span');
          _fitCtx!.font = '600 100px Prompt, sans-serif';
          // หน่วยอยู่บรรทัดล่าง (เหมือนการ์ดมลพิษ) จึงวัดเฉพาะตัวเลข; หน่วยยาวกว่าตัวเลขได้ไม่เกิน 0.65 เท่าของขนาดตัวเลข
          var w = _fitCtx!.measureText(parts[0].innerText).width / 100;
          w = Math.max(w, 0.4 * _fitCtx!.measureText(parts[1].innerText).width / 100);
          maxEm = Math.max(maxEm, w);
      });
      grid.style.setProperty('--ww', (maxEm * 1.05).toFixed(3));
      syncValueSizes();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWeatherValues);

  // วัดความกว้างจริงของตัวเลข (หน่วย em) แล้วให้ทุกการ์ดใช้ขนาดเดียวกันตามค่าที่ยาวที่สุด
  var _fitCtx: CanvasRenderingContext2D | null = null;
  function fitStatValues() {
      var grid = $q('.pollutants-grid');
      if (!grid) return;
      if (!_fitCtx) _fitCtx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
      _fitCtx!.font = '700 100px Prompt, sans-serif';
      var maxEm = 1.6;
      $qa('.stat-val').forEach(function (el) {
          // + ระยะห่างตัวอักษร (letter-spacing 0.05em ต่อตัว ใน detail.css) ที่ canvas ไม่ได้นับ
          var txt = el.innerText;
          maxEm = Math.max(maxEm, _fitCtx!.measureText(txt).width / 100 + txt.length * 0.05);
      });
      grid.style.setProperty('--w', (maxEm * 1.04).toFixed(3));
      syncValueSizes();
  }

  // ตัวเลขการ์ดมลพิษและสภาพอากาศขนาดเท่ากันทุกใบ: ให้ CSS คำนวณขนาดที่พอดีของแต่ละการ์ดก่อน
  // แล้วใช้ขนาดที่เล็กที่สุด (ใบที่ที่แคบสุด) กับทุกการ์ด จึงไม่มีใบไหนล้น
  // ข้อความสถานะอยู่บรรทัดเดียว: ถ้ายาวเกินช่อง ย่อตัวอักษรลงให้พอดี (ไม่เล็กกว่า 70% ของขนาดปกติ)
  function fitStatus() {
      var el = $('hero-status-pill');
      if (!el) return;
      el.style.fontSize = '';
      var base = parseFloat(getComputedStyle(el).fontSize);
      for (var i = 0; i < 3 && el.scrollWidth > el.clientWidth + 0.5; i++) {
          var cur = parseFloat(getComputedStyle(el).fontSize);
          el.style.fontSize = Math.max(base * 0.7, cur * (el.clientWidth / el.scrollWidth) - 0.2).toFixed(2) + 'px';
      }
  }

  function syncValueSizes() {
      var root = $q('.right-layout');
      if (!root) return;
      root.classList.remove('vals-synced');
      var min = Infinity, minStat = Infinity;
      $qa('.stat-val, .weather-val-box').forEach(function (el) {
          var f = parseFloat(getComputedStyle(el).fontSize);
          if (!(f > 0)) return;
          if (f < min) min = f;
          if (el.classList.contains('stat-val') && f < minStat) minStat = f;
      });
      if (!isFinite(min)) return;
      root.style.setProperty('--val-size', min.toFixed(2) + 'px');
      // มือถือ: ตัวเลขมลพิษเท่ากันเฉพาะในแถวมลพิษ (การ์ด SO2 ที่กว้างเต็มแถวไม่ใหญ่กว่าใบอื่น)
      root.style.setProperty('--stat-size', minStat.toFixed(2) + 'px');
      root.classList.add('vals-synced');
  }
  var syncRaf = 0;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStatValues);

  // การ์ดสภาพอากาศที่เปลี่ยนสีตามค่า: ไม่มีค่า (null) = กลับไปใช้สีประจำการ์ดใน CSS
  function setCardColor(metric: string, lv: WeatherLevel | null) {
      var card = $q('.weather-grid [data-metric="' + metric + '"]');
      if (!card) return;
      if (lv) {
          card.style.setProperty('--cx', lv.ink || lv.color);
          setNumColor(card, lv.color, outlineFor(lv.color, 0));
      } else {
          card.style.removeProperty('--cx');
          card.style.removeProperty('--num');
          card.classList.remove('num-outline');
          card.classList.remove('is-light');
      }
  }

  // การ์ดที่สีไม่เปลี่ยนตามค่า (แรงลม / ความกดอากาศ): ตัวเลขใช้สีประจำการ์ดใน CSS เส้นขอบเป็นสีนั้นที่เข้มลง ไม่มีค่า = ไม่มีขอบ
  function setFixedColor(metric: string, hasValue: boolean) {
      var card = $q('.weather-grid [data-metric="' + metric + '"]');
      if (!card) return;
      if (!hasValue) return setCardColor(metric, null);
      var cx = getComputedStyle(card).getPropertyValue('--cx').trim();
      setNumColor(card, cx, outlineFor(cx, 0));
  }

  // สีตัวเลขตามระดับ: --num = สีระดับ, --num-line = สีเส้นขอบตัวเลข ('' = ไม่มีขอบ), .is-light = พื้นสีนี้ต้องใช้รูปสีเข้ม
  function setNumColor(el: HTMLElement | null, color: string, line: string) {
      if (!el) return;
      el.style.setProperty('--num', color);
      el.style.setProperty('--num-line', line);
      el.classList.toggle('num-outline', line !== '');
      el.classList.toggle('is-light', isLightLevel(color));
  }

  function updateCard(key: PollutantType, val: unknown) {
      var valEl = $('val-' + key);
      if (!valEl) return;

      var num = (val === '-' || val === null || val === undefined) ? '--' : Number(val).toFixed(key === 'co' ? 2 : 1);
      valEl.innerText = num;
      // สีตัวเลข + ไอคอนของการ์ด (--cx) เปลี่ยนตามระดับของค่านั้นตามเกณฑ์กรมควบคุมมลพิษ ใช้สีเข้มของระดับให้อ่านง่ายบนพื้นการ์ด
      var card = $q('.pollutants-grid [data-metric="' + key + '"]');
      if (card) {
          var st = getPollutantStatus(key, val);
          var lv = tiers && tiers.length ? tiers : undefined;
          var lvl = st.level < 0 ? null : (lv ? lv[Math.min(st.level, lv.length - 1)] : TIERS[Math.min(st.level, TIERS.length - 1)]);
          var ink = lvl ? lvl.light : '#64748b';
          card.style.setProperty('--cx', ink);
          setNumColor(card, lvl ? lvl.color : '#64748b', lvl ? outlineFor(lvl.color) : '');
      }
      fitStatValues();

  }

  // PM10 ไปอยู่แทนการ์ดมลพิษแรกที่ไม่มีค่า (ถ้าสถานีนี้มี PM10) ใบที่ถูกแทนซ่อนไว้ท้ายตาราง จึงเหลือ 5 ใบที่เห็นเสมอ
  var CARD_ORDER = ['pm25', 'o3', 'co', 'no2', 'so2', 'pm10'];
  function placePm10(data: any) {
      var grid = $q('.pollutants-grid');
      var pm10Card = $q('[data-metric="pm10"]');
      if (!grid || !pm10Card) return;
      // เริ่มจากลำดับเดิมที่ PM10 ซ่อนอยู่ท้ายสุด แล้วค่อยสลับตามข้อมูลรอบนี้ (เรียกซ้ำตอนรีเฟรชได้)
      CARD_ORDER.forEach(function (k) {
          var c = $q('.pollutants-grid [data-metric="' + k + '"]');
          if (c) { c.classList.remove('is-off'); grid.appendChild(c); }
      });
      pm10Card.classList.add('is-off');
      var slot = pm10Slot(data);
      var target = slot ? $q('.pollutants-grid [data-metric="' + slot + '"]') : null;
      if (target) {
          grid.insertBefore(pm10Card, target);
          grid.appendChild(target);
          target.classList.add('is-off');
          pm10Card.classList.remove('is-off');
      }
      // กราฟที่เลือกอยู่เป็นของการ์ดที่ถูกซ่อน: กลับไปดู PM2.5
      var sel = $q('[data-metric="' + currentMetric + '"]');
      if (sel && sel.classList.contains('is-off')) {
          var base = $q('[data-metric="pm25"]');
          if (base) selectMetric(base, true);
      }
  }

  // การ์ดสภาพอากาศที่ค่าทั้งชุด (ล่าสุด + ย้อนหลัง 24 ชม.) เป็น 0 หมด ซ่อนไว้ แล้วให้การ์ดที่เหลือแบ่งแถวเท่ากัน
  var WEATHER_KEYS: Record<string, string[]> = {
      temp: ['temp'], hum: ['hum'], wind_speed: ['wind_speed', 'ws'], press: ['press', 'pressure']
  };
  function placeWeather(data: any) {
      var grid = $q('.weather-grid');
      if (!grid) return;
      var shown: HTMLElement[] = [];
      Object.keys(WEATHER_KEYS).forEach(function (k) {
          var c = $q('.weather-grid [data-metric="' + k + '"]');
          if (!c) return;
          var off = allZeroSeries(data, WEATHER_KEYS[k]);
          c.classList.toggle('is-off', off);
          c.classList.remove('is-wide', 'is-col2', 'is-row2');
          if (!off) shown.push(c);
      });
      grid.style.setProperty('--wn', String(Math.max(1, shown.length)));
      // มือถือ 2 คอลัมน์: การ์ดที่เหลือเป็นเลขคี่ ใบสุดท้ายกินเต็มแถว และติดคลาสตำแหน่งสำหรับเส้นคั่น
      if (shown.length > 1 && shown.length % 2 === 1) shown[shown.length - 1].classList.add('is-wide');
      shown.forEach(function (c, idx) {
          if (idx % 2 === 1 && !c.classList.contains('is-wide')) c.classList.add('is-col2');
          if (idx >= 2) c.classList.add('is-row2');
      });
      var sel = $q('[data-metric="' + currentMetric + '"]');
      if (sel && sel.classList.contains('is-off')) {
          var base = $q('[data-metric="pm25"]');
          if (base) selectMetric(base, true);
      }
  }

  // สีเส้นกราฟ = สีของการ์ดที่เลือก (--cx)
  function metricColor(): string {
      var card = $q('[data-metric="' + currentMetric + '"]');
      var c = card ? getComputedStyle(card).getPropertyValue('--cx').trim() : '';
      return c || '#38bdf8';
  }

  function selectMetric(card: HTMLElement, noScroll?: boolean) {
      var m = card.getAttribute('data-metric') as string;
      if (!METRICS[m]) return;
      currentMetric = m;
      $qa('[data-metric]').forEach(function (c) {
          var on = c === card;
          c.classList.toggle('is-selected', on);
          c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var label = $('trend-metric');
      // แยกชื่อ / หน่วยเป็น span (ข้อความคงที่ของแอปใน METRICS) ให้เลย์เอาต์ใหม่จัดลำดับ "ชื่อ ย้อนหลัง 24 ชม. หน่วย" ได้ เลย์เอาต์เดิมยังอ่านเป็น "ชื่อ · หน่วย"
      label.innerHTML = '<b class="tm-name">' + METRICS[m].name + '</b><span class="tm-sep"> · </span><span class="tm-unit">' + METRICS[m].unit + '</span>';
      // ตั้งที่ทั้งแผงกราฟ: ป้ายชื่อค่าและไอคอนหัวกราฟเปลี่ยนสีตามเส้นกราฟ
      $q('.trend-panel').style.setProperty('--trend-c', metricColor());
      renderChart();
      // มือถือ: กราฟอาจอยู่นอกจอ เลื่อนให้เห็นกราฟหลังกด
      var panel = $q('.trend-panel');
      var r = panel.getBoundingClientRect();
      if (!noScroll && (r.top < 0 || r.bottom > window.innerHeight)) {
          panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
  }

  function renderChart() {
      if (!currentData || !currentData.history || !currentData.history.length) return;
      var h = currentData.history;
      var svg = $('chart-svg');
      var box = $('chart-box');

      // วาดตามขนาดจริงของกล่อง (px) เพื่อให้ตัวอักษรและจุดไม่ถูกยืด/บีบ
      var w = Math.round(box.clientWidth), hgt = Math.round(box.clientHeight);
      if (w < 50 || hgt < 50) return;
      lastChartSize = w + 'x' + hgt;
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + hgt);

      var rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 14;
      // กราฟเตี้ย (จอกว้างแต่เตี้ย): ย่อตัวอักษรตามความสูงกล่อง ไม่ให้ขอบล่าง/ชื่อแกนกินจนเส้นกราฟแบนและตัวเลขแกนซ้อนกัน
      var fs = Math.max(9, Math.min(rem * 0.95, hgt / 7.2));
      // เว้นที่ซ้าย/ล่างให้ชื่อแกน (แกนตั้ง = ชื่อค่า (หน่วย), แกนนอน = เวลา)
      // กราฟแคบ (โทรศัพท์): ไม่วาดชื่อแกน (หัวกราฟบอกชื่อค่า/หน่วย/ช่วงเวลาอยู่แล้ว) ให้เส้นกราฟได้พื้นที่เต็ม
      var compact = w < 480;
      var padL = fs * (compact ? 2.9 : 4.6), padR = fs * (compact ? 1.2 : 1.6), padT = fs * 1.1, padB = fs * (compact ? 2 : 3.1);

      // ชั่วโมงที่สถานีไม่ส่งค่า (v = null) เว้นว่างไว้ ไม่ลากเส้นผ่าน
      var series = chartSeries(h, currentMetric);
      var daily = series.daily;
      var segs = segments(series.points);
      var vals: number[] = [];
      series.points.forEach(function (q) { if (q.v !== null) vals.push(q.v); });

      // ขอบบน/ล่างของแกน Y เว้นระยะตามช่วงข้อมูล (ไม่ปัดเป็นจำนวนเต็ม ค่าเล็กอย่าง CO 0.01-0.28 จึงยังเห็นเส้น)
      var dataMin = vals.length ? Math.min.apply(null, vals) : 0;
      var dataMax = vals.length ? Math.max.apply(null, vals) : 0;
      var span = dataMax - dataMin || Math.abs(dataMax) * 0.2 || 1;
      var min = dataMin - span * 0.12;
      var max = dataMax + span * 0.2;
      if (dataMin >= 0 && min < 0) min = 0;
      var labelDec = span < 1 ? 2 : (span < 10 ? 1 : 0);

      var plotH = hgt - padT - padB;
      var step = (w - padL - padR) / Math.max(1, series.points.length - 1);
      var pts: Array<{ x: number; y: number; v: number | null; t: string }> = [];
      for (var j = 0; j < series.points.length; j++) {
          var pv = series.points[j].v;
          var normY = pv === null ? 0 : (pv - min) / (max - min);
          pts.push({ x: padL + j * step, y: padT + plotH - normY * plotH, v: pv, t: series.points[j].t });
      }

      var baseY = padT + plotH;
      // แต่ละช่วงที่มีค่าต่อเนื่องเป็นเส้นและพื้นใต้เส้นของตัวเอง
      var line = '', area = '';
      segs.forEach(function (sg) {
          var d = 'M ' + pts[sg[0]].x + ' ' + pts[sg[0]].y;
          for (var k = sg[0] + 1; k <= sg[1]; k++) d += ' L ' + pts[k].x + ' ' + pts[k].y;
          line += d + ' ';
          if (sg[1] > sg[0]) area += d + ' L ' + pts[sg[1]].x + ' ' + baseY + ' L ' + pts[sg[0]].x + ' ' + baseY + ' Z ';
      });

      var rs = getComputedStyle(document.documentElement);
      var cGrid = rs.getPropertyValue('--chart-grid').trim() || 'rgba(255,255,255,0.08)';
      var cText = rs.getPropertyValue('--chart-text').trim() || '#94a3b8';
      var cDot = rs.getPropertyValue('--chart-dot').trim() || '#060b11';
      var col = metricColor();
      var svgHtml = '<defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + col + '" stop-opacity="0.18"/><stop offset="100%" stop-color="' + col + '" stop-opacity="0"/></linearGradient></defs>';

      for (var g = 0; g <= 2; g++) {
          var gy = baseY - (g / 2) * plotH;
          var gv = (min + (g / 2) * (max - min)).toFixed(labelDec);
          svgHtml += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (w - padR) + '" y2="' + gy + '" stroke="' + cGrid + '" stroke-dasharray="3"/>';
          // ไม่มีค่าเลย: ไม่มีสเกลให้บอก
          if (vals.length) svgHtml += '<text x="' + (padL - fs * 0.6) + '" y="' + (gy + fs * 0.35) + '" fill="' + cText + '" font-size="' + fs + '" text-anchor="end">' + gv + '</text>';
      }

      if (!vals.length) svgHtml += '<text x="' + (padL + (w - padL - padR) / 2) + '" y="' + (padT + plotH / 2 - fs * 0.5) + '" fill="' + cText + '" font-size="' + fs + '" text-anchor="middle">ไม่มีข้อมูลในช่วงนี้</text>';
      if (area) svgHtml += '<path d="' + area + '" fill="url(#cg)"/>';
      if (line) svgHtml += '<path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="' + Math.max(2, rem * 0.18) + '" stroke-linecap="round" stroke-linejoin="round"/>';

      // ป้ายเวลา: เว้นระยะไม่ให้ซ้อนกัน (ปกติทุก 4 จุด, จอแคบจะห่างขึ้น)
      var every = Math.max(4, Math.ceil((fs * 4.5) / step));
      var lastLabelIdx = -999;
      var dotR = Math.max(3, rem * 0.26);
      for (var p = 0; p < pts.length; p++) {
          var isLast = p === pts.length - 1;
          if ((p % every === 0) || (isLast && (p - lastLabelIdx) * step >= fs * 4.5)) {
              lastLabelIdx = p;
              svgHtml += '<text x="' + pts[p].x + '" y="' + (baseY + fs * 1.45) + '" fill="' + cText + '" font-size="' + fs + '" text-anchor="middle">' + pts[p].t + '</text>';
          }
          if (pts[p].v === null) continue;
          // ค่าที่ก่อนและหลังไม่มีค่า ไม่มีเส้นให้เห็น จึงแสดงจุดไว้ตลอด
          var alone = (p === 0 || pts[p - 1].v === null) && (isLast || pts[p + 1].v === null);
          svgHtml += '<circle cx="' + pts[p].x + '" cy="' + pts[p].y + '" r="' + dotR + '" fill="' + cDot + '" stroke="' + col + '" stroke-width="2" class="c-dot' + (alone ? ' is-alone' : '') + '" data-val="' + pts[p].v + '" data-time="' + pts[p].t + '" data-x="' + pts[p].x + '" data-y="' + pts[p].y + '" style="cursor:pointer"/>';
      }

      // ชื่อแกน (ข้อความคงที่ของแอป ไม่ได้มาจากต้นทาง)
      var info = METRICS[currentMetric];
      var axisFs = fs * 0.92;
      if (!compact) svgHtml += '<text class="axis-title" x="' + (padL + (w - padL - padR) / 2) + '" y="' + (hgt - fs * 0.3) + '" fill="' + cText + '" font-size="' + axisFs + '" font-weight="600" text-anchor="middle">' + (daily ? 'วันที่' : 'เวลา (น.)') + '</text>';
      // ชื่อแกนตั้ง: กราฟเตี้ย (จอเตี้ย) ชื่อเต็มอาจยาวกว่าความสูงกราฟ → เหลือแค่หน่วย และย่อตัวอักษรถ้ายังไม่พอ
      var yMid = hgt / 2;
      var yAvail = hgt - fs * 0.6;
      var yTitle = info.name + ' (' + info.unit + ')';
      var yFs = axisFs;
      if (yTitle.length * yFs * 0.56 > yAvail) yTitle = info.unit;
      if (yTitle.length * yFs * 0.56 > yAvail) yFs = Math.max(fs * 0.7, yAvail / (yTitle.length * 0.56));
      if (!compact) svgHtml += '<text class="axis-title" x="' + (fs * 1.05) + '" y="' + yMid + '" transform="rotate(-90 ' + (fs * 1.05) + ' ' + yMid + ')" fill="' + cText + '" font-size="' + yFs + '" font-weight="600" text-anchor="middle">' + yTitle + '</text>';

      svg.innerHTML = svgHtml;
      attachTooltips();
  }

  function attachTooltips() {
      var tip = $('chart-tooltip');
      var box = $('chart-box');
      var dots = $qa('.c-dot');

      dots.forEach(function (d) {
          function show() {
              var info = METRICS[currentMetric];
              var v = Number(d.getAttribute('data-val')).toFixed(info.dec);
              var t = d.getAttribute('data-time');
              tip.innerText = t + (/^\d\d:\d\d$/.test(t || '') ? ' น.' : '') + ' • ' + v + ' ' + info.unit;

              // viewBox = px จริงของกล่อง จึงใช้พิกัดจุดได้ตรง ๆ และไม่ให้ล้นขอบ
              var cx = Number(d.getAttribute('data-x'));
              var cy = Number(d.getAttribute('data-y'));
              var left = Math.min(Math.max(0, cx - tip.offsetWidth / 2), box.clientWidth - tip.offsetWidth);
              var top = cy - tip.offsetHeight - 10;
              if (top < 0) top = cy + 14;

              tip.style.left = left + 'px';
              tip.style.top = top + 'px';
              tip.style.opacity = '1';
          }
          function hide() { tip.style.opacity = '0'; }

          d.addEventListener('mouseenter', show);
          d.addEventListener('mouseleave', hide);
          d.addEventListener('touchstart', show);
          d.addEventListener('touchend', hide);
      });
  }

  function readCache() {
      try {
          var c = JSON.parse(localStorage.getItem(CACHE_KEY) as string);
          if (c && typeof c.t === 'number' && c.d) return c;
      } catch (e) { }
      return null;
  }

  function writeCache(d: unknown, c: PublicConfig | null) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(c ? { t: Date.now(), d: d, c: c } : { t: Date.now(), d: d })); } catch (e) { }
  }


  function fetchAirData() {
      fetchAir(function (d, cfg) {
          if (stopped || !d) return;
          applyConfig(cfg);
          show(d);
          if (!isPreview()) writeCache(d, cfg);
      });
  }

  function manualRefresh() {
      fetchAirData();
  }

  // วาดกราฟใหม่เมื่อกล่องกราฟเปลี่ยนขนาด (หมุนจอ / ย่อ-ขยายหน้าต่าง)
  var raf = 0;
  function onResize() {
      var box = $('chart-box');
      if (Math.round(box.clientWidth) + 'x' + Math.round(box.clientHeight) === lastChartSize) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(renderChart);
  }

  // ผูกปุ่มด้วย addEventListener แทน onclick ใน markup เดิม
  var cleanups: Array<() => void> = [];
  function on(el: EventTarget, type: string, fn: EventListener) {
      el.addEventListener(type, fn);
      cleanups.push(function () { el.removeEventListener(type, fn); });
  }

  applyTextZoomCompensation();
  setupStationPicker(on, isPreview());
  // ---------- ปุ่ม i: popup อธิบาย (เกณฑ์ AQI และคำอธิบายแต่ละการ์ด) ----------
  // popup ใช้โค้ดร่วมกับหน้าแรก (lib/legacy/aqi-modal.ts)
  var modals = setupModals(on);
  setupAqiModal(on, modals, $('btn-aqi-info'), function () { return currentData ? Number(currentData.aqi) : NaN; });

  // คำอธิบายแต่ละการ์ด: เติมเนื้อหาจาก METRIC_INFO แล้วเปิด
  var metricModal = $('metric-modal');
  var POLLUTANTS = ['pm25', 'pm10', 'o3', 'co', 'no2', 'so2'];
  function esc(t: string) {
      return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function openMetricInfo(key: string, trigger: HTMLElement) {
      var info = METRIC_INFO[key];
      if (!info) return;
      // สี popup = สีการ์ดตอนนี้ (เปลี่ยนตามระดับของค่า) ไม่มีการ์ด/ไม่มีค่าใช้สีประจำค่านั้น
      var infoCard = $q('[data-metric="' + key + '"]');
      var infoColor = infoCard ? getComputedStyle(infoCard).getPropertyValue('--cx').trim() : '';
      metricModal.style.setProperty('--mc', infoColor || info.color);
      // ตัวเลขค่าล่าสุดใช้สีเดียวกับตัวเลขบนการ์ด (สีตามเกณฑ์ตรง ๆ)
      var infoNum = infoCard ? infoCard.style.getPropertyValue('--num').trim() : '';
      metricModal.style.setProperty('--num', infoNum || infoColor || info.color);
      metricModal.style.setProperty('--num-line', infoCard ? infoCard.style.getPropertyValue('--num-line').trim() : '');
      metricModal.classList.toggle('num-outline', !!infoCard && infoCard.classList.contains('num-outline'));
      metricModal.classList.toggle('is-light', isLightLevel(infoNum));
      var svgIcon = key === 'pm25' ? $q('[data-metric="pm25"] .pm25-icon') : null;
      $('metric-modal-icon').innerHTML = svgIcon ? svgIcon.outerHTML : '<i class="fa-solid ' + info.icon + '"></i>';
      $('metric-modal-title').innerText = info.title;
      $('metric-modal-sub').innerText = info.sub;
      // หัว popup: ค่าล่าสุด + สถานะ (มลพิษคำนวณจากค่า, สภาพอากาศใช้คำบรรยายบนการ์ด)
      var status = '';
      var now = '';
      if (info.valId) {
          if (POLLUTANTS.indexOf(key) >= 0) {
              var pst = getPollutantStatus(key as PollutantType, currentData ? currentData[key] : null);
              status = pst.text === '-' ? '' : pst.text;
          } else {
              var ws = key === 'temp' ? tempStatus(currentData ? currentData.temp : null) : key === 'hum' ? humStatus(currentData ? currentData.hum : null) : null;
              status = ws ? ws.text : '';
          }
          now = '<span class="info-hero-label">ค่าล่าสุด</span>'
              + '<span class="info-hero-val">' + esc($(info.valId).innerText) + '<small>' + esc(info.unit || '') + '</small></span>'
              + (status ? '<span class="info-hero-status">' + esc(status) + '</span>' : '');
      }
      $('metric-modal-now').innerHTML = now;

      var html = '<ul class="info-facts">';
      info.sections.forEach(function (sec) {
          html += '<li><span class="info-fact-icon"><i class="fa-solid ' + sec.icon + '"></i></span>'
              + '<div><b>' + esc(sec.title) + '</b><p>' + esc(sec.text) + '</p></div></li>';
      });
      html += '</ul>';
      if (info.levels) {
          // ชื่อระดับในแถบเกณฑ์: ภาษาไทยไม่มีเว้นวรรค เบราว์เซอร์อาจตัดกลางคำ (เช่น "ผลกระ|ทบ")
          // ชื่อที่ลงท้าย "ต่อสุขภาพ" ให้ตัดบรรทัดตรงหน้า "ต่อสุขภาพ" เท่านั้น (ทั้งสองท่อนห้ามตัดในตัว)
          var scaleName = function (t: string) {
              var k = String(t).lastIndexOf('ต่อสุขภาพ');
              if (k <= 0) return esc(t);
              return '<span class="nb">' + esc(String(t).slice(0, k)) + '</span><wbr><span class="nb">' + esc(String(t).slice(k)) + '</span>';
          };
          // แถบเกณฑ์: ช่องที่ตรงกับสถานะตอนนี้เด่นขึ้นและมีป้าย "ตอนนี้"
          html += '<div class="info-scale"><div class="info-scale-title">' + esc(info.levelsTitle || 'เกณฑ์') + '</div>'
              + '<ol class="info-scale-bar" style="--n:' + info.levels.length + '">';
          info.levels.forEach(function (lv) {
              var cur = status !== '' && lv.text === status;
              html += '<li class="' + (cur ? 'is-now' : '') + '" style="--lc:' + lv.color + '">'
                  + (cur ? '<span class="info-scale-now">ตอนนี้</span>' : '')
                  + '<span class="info-scale-seg"></span><b>' + scaleName(lv.text) + '</b><small>' + esc(lv.range) + '</small></li>';
          });
          html += '</ol></div>';
      }
      if (info.note) html += '<p class="info-note"><i class="fa-solid fa-circle-info"></i>' + esc(info.note) + '</p>';
      $('metric-modal-body').innerHTML = html;
      modals.open(metricModal, trigger);
  }
  $qa('[data-info]').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
      on(btn, 'click', function (e) {
          e.stopPropagation(); // ไม่ให้การ์ดถูกเลือกไปดูกราฟด้วย
          openMetricInfo(btn.getAttribute('data-info') || '', btn);
      });
      on(btn, 'keydown', function (e) { e.stopPropagation(); });
  });

  on($('btn-refresh'), 'click', function () { manualRefresh(); });
  // ปุ่มเดียวกันในแถบเมนูล่างจอของโทรศัพท์ (components/PhoneNav.tsx)
  var phoneRefresh = $('btn-refresh-phone');
  if (phoneRefresh) on(phoneRefresh, 'click', function () { manualRefresh(); });
  $qa('[data-metric]').forEach(function (card) {
      on(card, 'click', function () { selectMetric(card); });
      on(card, 'keydown', function (e) {
          var k = (e as KeyboardEvent).key;
          if (k === 'Enter' || k === ' ') { e.preventDefault(); selectMetric(card); }
      });
  });
  $q('.trend-panel').style.setProperty('--trend-c', metricColor());
  var cached = readCache();
  if (cached && (Date.now() - cached.t) < CACHE_TTL) {
      applyConfig(cached.c);
      show(cached.d);
  }
  listenPreview(on, function (cfg, aqi) {
      previewCfg = cfg;
      previewAqi = aqi;
      applyConfig(null);
      // ยังไม่มีข้อมูลจริง (ต้นทางล่ม): ใช้ค่า AQI ทดลองอย่างเดียว ส่วนอื่นแสดง --
      if (lastReal) show(lastReal);
      else if (aqi !== null) { show({ aqi: aqi }); lastReal = null; }
  });
  fetchAirData();
  var pollTimer = setInterval(function () { fetchAirData(); }, 5 * 60 * 1000);
  // โหลดหน้าใหม่ทุกชั่วโมงเพื่อรับโค้ดเวอร์ชันล่าสุด (?t= กันแคช)
  var reloadTimer = setInterval(function () { location.replace(location.pathname + '?t=' + Date.now()); }, 3600000);
  var ro: ResizeObserver | null = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe($('chart-box')); }
  on(window, 'resize', onResize);
  on(window, 'resize', function () {
      cancelAnimationFrame(syncRaf);
      syncRaf = requestAnimationFrame(function () { syncValueSizes(); fitStatus(); });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (!stopped) fitStatus(); });

  return function cleanup() {
      stopped = true;
      clearInterval(pollTimer);
      clearInterval(reloadTimer);
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      cleanups.forEach(function (fn) { fn(); });
  };
}
