import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as local from '../src/lib/kakao/local.ts';
import { generateCandidates } from '../src/lib/midpoint/candidates.ts';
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

test('default restaurant shortlist expands 3/5/8km, retains sparse results, and never substitutes station/centroid', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  const radii = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    assert.equal(u.searchParams.get('category_group_code'), 'FD6');
    radii.push(Number(u.searchParams.get('radius')));
    return Response.json({ documents: radii.length === 1 ? [doc('1')] : [] });
  });
  const sparse = await generateCandidates(center);
  assert.deepEqual(radii, [3000, 5000, 8000]);
  assert.equal(sparse.length, 1); assert.equal(sparse[0].id, 'kakao:1');
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [] }));
  assert.deepEqual(await generateCandidates(center), []);
});

test('restaurant shortlist caps nearest distinct Kakao IDs at five without collapsing spaced names', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return Response.json({ documents: [doc('0'), ...Array.from({ length: 9 }, (_, i) => doc(String(i), { x: String(127 + i / 100) }))] }); });
  const result = await generateCandidates(center);
  assert.equal(calls, 1); assert.equal(result.length, 5);
  assert.equal(new Set(result.map(c => c.id)).size, 5);
  assert.deepEqual(result.map(c => c.id), ['kakao:0', 'kakao:1', 'kakao:2', 'kakao:3', 'kakao:4']);
  assert.ok(result.every(c => c.name === '온 식당 강남 지점'));
});

test('explicit station mode retains line-name dedupe, area fallback and stable centroid identities', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  let phase = 'stations';
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    assert.notEqual(u.searchParams.get('category_group_code'), 'FD6');
    const stations = phase === 'stations' ? [doc('1', { place_name: '강남역 2호선' }), doc('2', { place_name: '강남역 신분당선' }), doc('3', { place_name: '역삼역 2호선' }), doc('4', { place_name: '선릉역 2호선' })] : [];
    return Response.json({ documents: u.pathname.includes('category') ? stations : phase === 'areas' ? [doc('9', { place_name: '검증 지역' })] : [] });
  });
  const stations = await generateCandidates(center, { kind: 'station' });
  assert.deepEqual(stations.map(c => c.name), ['강남역', '역삼역', '선릉역']);
  assert.equal(stations[0].id, 'kakao:1');
  phase = 'areas';
  const areas = await generateCandidates(center, { kind: 'station' });
  assert.equal(areas[0].source, 'area'); assert.equal(areas[0].id, 'kakao:9');
  phase = 'empty';
  const empty = await generateCandidates(center, { kind: 'station' });
  assert.equal(empty[0].source, 'centroid'); assert.equal(empty[0].id, 'centroid:37.5,127');
});

test('station and area adapters only return identified finite locations', async (t) => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [doc('1'), doc('2', { x: 'Infinity' }), doc('3', { y: '-91' }), doc('', {}), doc('4', { x: '181' })] }));
  for (const result of [await local.searchNearbyStations(center, 3000), await local.searchNearbyAreas(center)]) {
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

test('zero restaurant results in selected regions issue no restaurant routes and provider failures never fall back to stations', async (t) => {
  const { computeMidpoint } = await import('../src/lib/midpoint/compute.ts');
  process.env.KAKAO_REST_API_KEY = 'offline';
  const searches = []; let routes = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    if (u.hostname === 'apis-navi.kakaomobility.com') { routes++; return Response.json({ routes: [{ result_code: 0, summary: { duration: 600 } }] }); }
    assert.equal(u.hostname, 'dapi.kakao.com'); searches.push(u.searchParams.get('category_group_code'));
    return Response.json({ documents: u.searchParams.get('category_group_code') === 'SW8' ? [{ id: 's', place_name: '단일역', x: '127', y: '37.5' }] : [] });
  });
  assert.deepEqual(await computeMidpoint([{ id: 'a', name: 'A', addressLabel: 'x', lat: center.lat, lng: center.lng, transportMode: 'car' }]), []);
  assert.deepEqual(searches, ['SW8', 'SW8', 'SW8', 'SW8', 'SW8', 'FD6']);
  assert.equal(routes, 2);
  t.mock.method(globalThis, 'fetch', async () => new Response('offline', { status: 503 }));
  await assert.rejects(generateCandidates(center));
});
