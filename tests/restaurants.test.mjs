import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as local from '../src/lib/kakao/local.ts';
const center = { lat: 37.5, lng: 127 };
const doc = (id, patch = {}) => ({ id, place_name: '온 식당 강남 지점', category_name: '음식점 > 한식', address_name: '서울 지번', road_address_name: '서울 도로 1', phone: '02-123-4567', place_url: `http://place.map.kakao.com/${id}`, x: '127.01', y: '37.51', ...patch });

test('FD6 guarded adapter preserves full restaurant metadata and stable Kakao identities', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(url);
    assert.equal(target.pathname, '/v2/local/search/category.json');
    assert.deepEqual(Object.fromEntries(target.searchParams), { category_group_code: 'FD6', x: '127', y: '37.5', radius: '3000', sort: 'distance', size: '15' });
    assert.equal(options.cache, 'no-store');
    return Response.json({ documents: [doc('11'), doc('12', { place_name: '온 식당 강남 2호점' }), doc('11')] });
  });
  assert.equal(typeof local.searchNearbyRestaurants, 'function');
  const candidates = await local.searchNearbyRestaurants(center, 3000);
  assert.equal(candidates.length, 2);
  assert.deepEqual(candidates[0], { id: 'kakao:11', kakaoId: '11', name: '온 식당 강남 지점', source: 'restaurant', lat: 37.51, lng: 127.01, category: '음식점 > 한식', address: '서울 지번', roadAddress: '서울 도로 1', phone: '02-123-4567', placeUrl: 'http://place.map.kakao.com/11' });
  assert.equal(candidates[1].name, '온 식당 강남 2호점');
});

test('restaurant adapter rejects invalid identity/name/finite coordinate bounds and omits unsafe URLs or unavailable metadata', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  const invalid = [{ x: '' }, { y: 'NaN' }, { y: 'Infinity' }, { y: '91' }, { y: '-91' }, { x: '181' }, { x: '-181' }, { id: '' }, { id: null }, { place_name: ' ' }];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [
    ...invalid.map((patch, i) => doc(String(i), patch)),
    doc('20', { place_url: 'javascript:alert(1)', phone: '', category_name: '', road_address_name: '' }),
    doc('21', { place_url: 'https://place.map.kakao.com.evil.test/21' }),
    doc('22', { place_url: 'https://evil@place.map.kakao.com/22' }),
    doc('23', { place_url: 'https://place.map.kakao.com/23' }),
  ] }));
  const result = await local.searchNearbyRestaurants(center, 3000);
  assert.equal(result.length, 4);
  assert.equal(result[0].phone, undefined); assert.equal(result[0].category, undefined);
  assert.equal(result[0].roadAddress, undefined);
  for (const c of result.slice(0, 3)) assert.equal(c.placeUrl, undefined);
  assert.equal(result[3].placeUrl, 'https://place.map.kakao.com/23');
  for (const field of ['rating', 'price', 'hours', 'photo']) assert.equal(result[0][field], undefined);
});

test('station adapter only returns identified finite locations', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [doc('1'), doc('2', { x: 'Infinity' }), doc('3', { y: '-91' }), doc('', {}), doc('4', { x: '181' })] }));
  for (const result of [await local.searchNearbyStations(center, 3000)]) {
    assert.equal(result.length, 1); assert.equal(result[0].id, 'kakao:1');
  }
});

test('expired calculation owner cannot send FD6 search requests', async (t) => {
  const { execution } = await import('../src/lib/protections/execution.ts');
  process.env.KAKAO_REST_API_KEY = 'offline';
  const http = t.mock.method(globalThis, 'fetch', async () => { throw Error('must never call provider'); });
  await assert.rejects(execution.run({ assertOwner: async () => false, quotaDenied: false, quotaUnavailable: false }, () => local.searchNearbyRestaurants(center, 3000)));
  assert.equal(http.mock.callCount(), 0);
});

test('kakao-provided distance is kept as an integer; malformed distance falls back to none', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [doc('1', { distance: '87.6' }), doc('2', { distance: 'abc' }), doc('3', { distance: '' })] }));
  const result = await local.searchNearbyRestaurants(center, 1000);
  assert.deepEqual(result.map(r => r.distanceMeters), [88, undefined, undefined]);
});

test('malformed Kakao payloads are rejected instead of treated as empty', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ meta: {} }));
  await assert.rejects(local.searchNearbyRestaurants(center, 1000));
  await assert.rejects(local.countRestaurantsInRect('127,37.5,127.01,37.51'));
});
