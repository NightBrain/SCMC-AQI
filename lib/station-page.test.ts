import { describe, expect, test } from 'vitest';
import { sourceCredit } from './air-sources';
import { OFFICIAL_LEVELS } from './config/defaults';
import { renderStationMarkup } from './station-page';

const credit = sourceCredit('https://air4thai.com/forweb/getStationData.php?stationID=68t');
const base = { levels: OFFICIAL_LEVELS, stationName: 'ทดสอบ', slug: 'x' };

const SIGNAGE = '<div class="footer-info"><span id="station-name">a</span> | <span id="current-time">t</span></div><a href="/detail">d</a>';
const DETAIL = '<div><main>m</main></div><script src="/js/dashboard.js"></script>';

describe('source credit', () => {
  test('only air4thai stations have one', () => {
    expect(credit?.text).toContain('กรมควบคุมมลพิษ');
    expect(sourceCredit('https://dashboard.acair.cmu.ac.th/api/data')).toBeNull();
  });

  test('signage: placed right after the footer line', () => {
    const html = renderStationMarkup(SIGNAGE, { ...base, credit });
    expect(html).toMatch(/<\/div>\s*<div class="data-source"><a href="https:\/\/air4thai\.com"[^>]*>ที่มาข้อมูล/);
  });

  test('detail: placed after </main>', () => {
    const html = renderStationMarkup(DETAIL, { ...base, credit });
    expect(html).toMatch(/<\/main>\s*<p class="data-source">/);
  });

  test('no credit -> markup unchanged', () => {
    expect(renderStationMarkup(DETAIL, base)).not.toContain('data-source');
    expect(renderStationMarkup(SIGNAGE, { ...base, credit: null })).not.toContain('data-source');
  });
});

const HEADER = '<div><h1 class="brand-title">Air Quality Check <span class="brand-by">by SCMC</span> <span class="brand-sub"><i></i> <span id="station-name">x</span></span></h1></div><a href="/detail">d</a>';
const picks = [
  { slug: 'cmu', name: 'CMU', lat: 18.8, lng: 98.95, isDefault: true },
  { slug: 'a-b', name: 'สถานี <A>', lat: null, lng: null, isDefault: false },
];

describe('source logo', () => {
  test('logo goes right before the station name (detail header with picker, and signage footer)', () => {
    const html = renderStationMarkup(HEADER, { ...base, stations: picks, currentSlug: 'cmu', logo: 'air4thai' });
    expect(html).toContain('<img class="station-logo logo-air4thai" src="/source-logos/air4thai.png" alt="Air4Thai"><span id="station-name">');
    expect(html).toMatch(/<span class="station-picker">[^]*station-logo[^]*<\/select><\/span>/);
    expect(renderStationMarkup(SIGNAGE, { ...base, logo: 'cmu' })).toContain('<img class="station-logo logo-cmu" src="/source-logos/acair.png" alt="ACAIR"><span id="station-name">');
  });
  test('no logo option = markup unchanged', () => {
    expect(renderStationMarkup(SIGNAGE, base)).not.toContain('station-logo');
  });
});

describe('station picker', () => {
  test('DustBoy page: its own option, calendar link and search enabled even with one admin station', () => {
    const page = HEADER + '<a href="/calendar">c</a><a href="/map">m</a>';
    const html = renderStationMarkup(page, { ...base, slug: undefined, stationName: 'ร้าน <B>', stations: picks.slice(0, 1), currentSlug: 'dustboy-12', dustboy: '12', searchDustboy: true, logo: 'dustboy' });
    expect(html).toContain('data-search="/source-logos/dustboy.png"');
    expect(html).toContain('<option value="dustboy-12" data-url="/dustboy/12/detail" data-dustboy="1" selected>ร้าน &lt;B&gt;</option>');
    expect(html).toContain('href="/dustboy/12/calendar"');
    expect(html).toContain('href="/map"');
    expect(html).toContain('class="station-logo logo-dustboy"');
    expect(renderStationMarkup(page, { ...base, stations: picks.slice(0, 1), currentSlug: 'cmu' })).not.toContain('station-select');
  });

  test('renders options with urls, coordinates and the current station selected', () => {
    const html = renderStationMarkup(HEADER, { ...base, slug: undefined, stationName: 'CMU', stations: picks, currentSlug: 'cmu' });
    expect(html).toContain('<select id="station-select"');
    expect(html).toContain('<option value="cmu" data-url="/detail" data-lat="18.8" data-lng="98.95" selected>CMU</option>');
    expect(html).toContain('<option value="a-b" data-url="/s/a-b/detail">สถานี &lt;A&gt;</option>');
    expect(html).toContain('data-auto="1"');
    expect(html).toContain('id="station-note"');
  });
  test('h1 keeps only the site title; the station line moves out with balanced markup', () => {
    const html = renderStationMarkup(HEADER, { ...base, stations: picks, currentSlug: 'cmu' });
    expect(html).toContain('<h1 class="brand-h1">Air Quality Check <span class="brand-by">by SCMC</span></h1><div class="brand-sub">');
    expect(/<h1[^>]*>([^]*?)<\/h1>/.exec(html)![1]).not.toContain('select');
    const count = (re: RegExp) => (html.match(re) || []).length;
    expect(count(/<span\b/g)).toBe(count(/<\/span>/g));
    expect(count(/<div\b/g)).toBe(count(/<\/div>/g));
  });
  test('the pin icon sits inside the clickable picker', () => {
    const html = renderStationMarkup(HEADER, { ...base, stations: picks, currentSlug: 'cmu' });
    expect(html).toMatch(/<span class="station-picker"><i><\/i> <span id="station-name">/);
    expect(html).not.toMatch(/<div class="brand-sub"><i>/);
  });
  test('keeps internal link rewriting working (picker uses data-url, not href)', () => {
    const html = renderStationMarkup(HEADER, { ...base, slug: 'a-b', stations: picks, currentSlug: 'a-b' });
    expect(html).toContain('href="/s/a-b/detail"');
    expect(html).toContain('<option value="a-b" data-url="/s/a-b/detail" selected>');
  });
  test('calendar link follows the station: /calendar for the default, /s/<slug>/calendar otherwise', () => {
    const m = '<a href="/calendar">c</a>';
    expect(renderStationMarkup(m, { ...base, slug: undefined })).toContain('href="/calendar"');
    expect(renderStationMarkup(m, { ...base, slug: 'a-b' })).toContain('href="/s/a-b/calendar"');
  });
  test('omitted with a single station, on signage markup, or without the header', () => {
    expect(renderStationMarkup(HEADER, { ...base, stations: [picks[0]], currentSlug: 'cmu' })).not.toContain('station-select');
    expect(renderStationMarkup(SIGNAGE, { ...base, stations: picks, currentSlug: 'cmu' })).not.toContain('station-select');
    expect(renderStationMarkup(HEADER, base)).not.toContain('station-select');
  });
});

