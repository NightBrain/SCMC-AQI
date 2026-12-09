import { describe, expect, test } from 'vitest';
import { air4thaiStationId, air4thaiStationUrl, isAir4Thai, isOpenAq, isWaqi, openaqLocationId, openaqLocationUrl, sourceInfo, sourceKindOf, sourceUrlHasSecret, validAir4ThaiId, waqiStationId, waqiStationUrl } from './station-source';

describe('station source helpers', () => {
  test('isAir4Thai goes by hostname only', () => {
    expect(isAir4Thai('https://air4thai.com/forweb/getStationData.php?stationID=68t')).toBe(true);
    expect(isAir4Thai('https://www.air4thai.com/x')).toBe(true);
    expect(isAir4Thai('https://dashboard.acair.cmu.ac.th/api/data')).toBe(false);
    expect(isAir4Thai('https://evil.example/air4thai.com')).toBe(false);
    expect(isAir4Thai('https://air4thai.com.evil.example/')).toBe(false);
    expect(isAir4Thai('not a url')).toBe(false);
  });

  test('station id: letters/digits up to 12 chars', () => {
    expect(validAir4ThaiId('68t')).toBe(true);
    expect(validAir4ThaiId('')).toBe(false);
    expect(validAir4ThaiId('a b')).toBe(false);
    expect(validAir4ThaiId('1234567890123')).toBe(false);
    expect(validAir4ThaiId('68t&x=1')).toBe(false);
  });

  test('air4thaiStationUrl builds the per-station URL and round-trips', () => {
    const url = air4thaiStationUrl(' 68t ');
    expect(url).toBe('https://air4thai.com/forweb/getStationData.php?stationID=68t');
    expect(air4thaiStationId(url as string)).toBe('68t');
    expect(air4thaiStationUrl('')).toBeNull();
    expect(air4thaiStationUrl('68t/../x')).toBeNull();
  });

  test('sourceKindOf picks air4thai only when there is a station id to edit', () => {
    expect(sourceKindOf('https://air4thai.com/forweb/getStationData.php?stationID=27t')).toBe('air4thai');
    expect(sourceKindOf('https://air4thai.com/forweb/getAQI_JSON.php')).toBe('cmu');
    expect(sourceKindOf('https://dashboard.acair.cmu.ac.th/api/data?reslution=')).toBe('cmu');
    expect(sourceKindOf(undefined)).toBe('cmu');
  });

  test('sourceInfo labels the source for the admin table', () => {
    expect(sourceInfo('https://air4thai.com/forweb/getStationData.php?stationID=68t')).toEqual({ kind: 'air4thai', label: 'air4thai · กรมควบคุมมลพิษ', host: 'air4thai.com' });
    expect(sourceInfo('https://dashboard.acair.cmu.ac.th/api/data?reslution=')).toEqual({ kind: 'cmu', label: 'CMU', host: 'dashboard.acair.cmu.ac.th' });
    expect(sourceInfo('https://sensor.example.org/aqi.json')).toEqual({ kind: 'cmu', label: 'API รูปแบบ CMU', host: 'sensor.example.org' });
    expect(sourceInfo('garbage')).toEqual({ kind: 'cmu', label: 'API รูปแบบ CMU', host: '' });
  });

  test('WAQI: host check, station url round-trip, token never in url', () => {
    expect(isWaqi('https://api.waqi.info/feed/@5775/')).toBe(true);
    expect(isWaqi('https://api.waqi.info.evil.example/feed/@5775/')).toBe(false);
    expect(isWaqi('https://aqicn.org/station/x')).toBe(false);
    expect(waqiStationUrl('5775')).toBe('https://api.waqi.info/feed/@5775/');
    expect(waqiStationUrl(' @5775 ')).toBe('https://api.waqi.info/feed/@5775/');
    expect(waqiStationUrl('12a')).toBeNull();
    expect(waqiStationUrl('A99496')).toBe('https://api.waqi.info/feed/@A99496/');
    expect(waqiStationUrl('@a99496')).toBe('https://api.waqi.info/feed/@A99496/');
    expect(waqiStationUrl('AA1')).toBeNull();
    expect(waqiStationUrl('A')).toBeNull();
    expect(waqiStationId('https://api.waqi.info/feed/@A99496/')).toBe('A99496');
    expect(waqiStationUrl('')).toBeNull();
    expect(waqiStationUrl('1234567890')).toBeNull();
    expect(waqiStationId('https://api.waqi.info/feed/@5775/')).toBe('5775');
    expect(waqiStationId('https://api.waqi.info/feed/chiang-mai/')).toBeNull();
    expect(waqiStationId('https://api.waqi.info/search/?keyword=x')).toBeNull();
    expect(sourceKindOf('https://api.waqi.info/feed/@5775/')).toBe('waqi');
    expect(sourceInfo('https://api.waqi.info/feed/@5775/')).toEqual({ kind: 'waqi', label: 'WAQI', host: 'api.waqi.info' });
    expect(sourceUrlHasSecret('https://api.waqi.info/feed/@5775/?token=SECRET')).toBe(true);
    expect(sourceUrlHasSecret('https://api.waqi.info/feed/@5775/')).toBe(false);
  });

  test('OpenAQ: host check, location url round-trip, key never in url', () => {
    expect(isOpenAq('https://api.openaq.org/v3/locations/2178/latest')).toBe(true);
    expect(isOpenAq('https://api.openaq.org.evil.example/v3/locations/2178/latest')).toBe(false);
    expect(openaqLocationUrl('2178')).toBe('https://api.openaq.org/v3/locations/2178/latest');
    expect(openaqLocationUrl('21 78')).toBeNull();
    expect(openaqLocationUrl('../x')).toBeNull();
    expect(openaqLocationId('https://api.openaq.org/v3/locations/2178/latest')).toBe('2178');
    expect(openaqLocationId('https://api.openaq.org/v3/locations/2178')).toBeNull();
    expect(sourceKindOf('https://api.openaq.org/v3/locations/2178/latest')).toBe('openaq');
    expect(sourceInfo('https://api.openaq.org/v3/locations/2178/latest')).toEqual({ kind: 'openaq', label: 'OpenAQ', host: 'api.openaq.org' });
    expect(sourceUrlHasSecret('https://api.openaq.org/v3/locations/2178/latest?api_key=SECRET')).toBe(true);
    expect(sourceUrlHasSecret('https://api.openaq.org/v3/locations/2178/latest?limit=5')).toBe(false);
  });

  test('IQAir is no longer a source: its host is treated as a plain CMU-format URL', () => {
    const u = 'https://api.airvisual.com/v2/city?city=Chiang%20Mai&state=Chiang%20Mai&country=Thailand';
    expect(sourceKindOf(u)).toBe('cmu');
    expect(sourceInfo(u).kind).toBe('cmu');
  });
});
