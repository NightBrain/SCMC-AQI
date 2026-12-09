import { describe, expect, test } from 'vitest';
import { air4thaiStationId, air4thaiStationUrl, iqairCityUrl, iqairLocationFromUrl, iqairUrlHasKey, isAir4Thai, isIqAir, sourceInfo, sourceKindOf, validAir4ThaiId } from './station-source';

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

  test('IQAir: host check, city url round-trip, key never in url', () => {
    expect(isIqAir('https://api.airvisual.com/v2/city?city=Lamphun&state=Lamphun&country=Thailand')).toBe(true);
    expect(isIqAir('https://www.iqair.com/thailand')).toBe(false);
    expect(isIqAir('https://api.airvisual.com.evil.example/v2/city')).toBe(false);
    const url = iqairCityUrl({ city: 'Chiang Mai', state: 'Chiang Mai', country: 'Thailand' });
    expect(url).toBe('https://api.airvisual.com/v2/city?city=Chiang%20Mai&state=Chiang%20Mai&country=Thailand');
    expect(iqairLocationFromUrl(url as string)).toEqual({ city: 'Chiang Mai', state: 'Chiang Mai', country: 'Thailand' });
    expect(iqairCityUrl({ city: '', state: 'x', country: 'y' })).toBeNull();
    expect(iqairCityUrl({ city: 'a<b', state: 'x', country: 'y' })).toBeNull();
    expect(iqairLocationFromUrl('https://api.airvisual.com/v2/nearest_city')).toBeNull();
    expect(iqairUrlHasKey('https://api.airvisual.com/v2/city?city=a&state=b&country=c&key=SECRET')).toBe(true);
    expect(iqairUrlHasKey('https://api.airvisual.com/v2/city?city=a&state=b&country=c')).toBe(false);
    expect(sourceKindOf(url as string)).toBe('iqair');
    expect(sourceInfo(url as string)).toEqual({ kind: 'iqair', label: 'IQAir', host: 'api.airvisual.com' });
  });
});
