import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeMidpoint } from '../src/lib/midpoint/compute.ts';
import { protectedResults } from '../src/lib/protections/results.ts';
import { protectionStore } from '../src/lib/protections/store.ts';
const people = [
  { id: 'a', name: 'A', addressLabel: 'x', lat: 37.48, lng: 126.99, transportMode: 'transit', homeLat: 37.52, homeLng: 127.01, returnTransportMode: 'transit' },
  { id: 'b', name: 'B', addressLabel: 'y', lat: 37.52, lng: 127.01, transportMode: 'transit', homeLat: 37.48, homeLng: 126.99, returnTransportMode: 'transit' },
];
function fixture(t, limit = Infinity) {
  process.env.TMAP_APP_KEY = 'offline'; process.env.KAKAO_REST_API_KEY = 'offline'; delete process.env.TRANSIT_PROVIDER;
  let attempts = 0; const http = []; const foodSearches = []; let active = 0; let peak = 0;
  t.mock.method(protectionStore, 'reserve', async () => ++attempts <= limit);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'dapi.kakao.com') {
      if (u.searchParams.get('category_group_code') === 'SW8') return Response.json({ documents: [
        { id: 'center', place_name: '중앙역', x: '127', y: '37.5' },
        { id: 'north', place_name: '북쪽역', x: '127', y: '37.54' },
        { id: 'south', place_name: '남쪽역', x: '127', y: '37.46' },
      ] });
      assert.equal(u.searchParams.get('category_group_code'), 'FD6');
      foodSearches.push(u);
      return Response.json({ documents: Array.from({ length: 8 }, (_, i) => ({ id: `${u.searchParams.get('y')}-${i}`, place_name: `식당 ${i} 지점`, category_group_code: 'FD6', x: String(127.001 + i * .001), y: u.searchParams.get('y') })) });
    }
    assert.equal(u.href, 'https://apis.openapi.sk.com/transit/routes/sub');
    const body = JSON.parse(init.body); http.push(body); active++; peak = Math.max(peak, active);
    await new Promise(r => setTimeout(r, 1)); active--;
    const y = Number(body.startX) === 127 || Number(body.startX) > 127.0001 && Number(body.startX) < 127.009 ? Number(body.startY) : Number(body.endY);
    const time = y === 37.5 ? 50 : y === 37.54 ? 20 : 30;
    return Response.json({ metaData: { plan: { itineraries: [{ totalTime: time * 60 }] } } });
  });
  return { http, foodSearches, attempts: () => attempts, peak: () => peak };
}

test('two-stage pipeline ranks diverse region roundtrips before food search, then routes actual restaurants within 16N bound', async t => {
  const f = fixture(t);
  const result = await computeMidpoint(people, { food: '한식' });
  assert.equal(f.foodSearches.length, 2);
  assert.deepEqual(f.foodSearches.map(u => Number(u.searchParams.get('y'))), [37.54, 37.46]);
  assert.ok(f.foodSearches.every(u => u.searchParams.get('query') === '한식'));
  assert.equal(f.attempts(), 32); assert.equal(f.http.length, 32); assert.ok(f.peak() <= 5);
  assert.equal(result.length, 3); assert.ok(result.every(c => c.source === 'restaurant'));
  assert.equal(result[0].regionSelection.evaluated.length, 3);
  assert.deepEqual(result[0].regionSelection.selectedIds, ['kakao:north', 'kakao:south']);
  assert.ok(result[0].regionSelection.evaluated.every(c => c.etas.every(e => !e.estimated)));
  for (const c of result) for (const p of people) {
    assert.ok(f.http.some(b => b.startY === String(p.lat) && b.startX === String(p.lng) && b.endX === String(c.lng) && b.endY === String(c.lat)));
    assert.ok(f.http.some(b => b.startY === String(c.lat) && b.startX === String(c.lng) && b.endX === String(p.homeLng) && b.endY === String(p.homeLat)));
  }
  assert.deepEqual(result.map(c => c.maxMinutes), result.map(c => c.maxMinutes).toSorted((a,b) => a-b));
});

test('both stages share the same reservation gate; final restaurant estimates preserve quota reason', async t => {
  const f = fixture(t, 14);
  const result = await computeMidpoint(people);
  assert.equal(f.attempts(), 32); assert.equal(f.http.length, 14); assert.equal(result.length, 3);
  assert.ok(result.some(c => c.etas.some(e => e.homeward.estimateReason === 'quota' || e.outbound.estimateReason === 'quota')));
});

test('all estimated regions stop before food search with explicit quota message, no cached fabricated optimum', async t => {
  const f = fixture(t, 0); let published = false;
  const store = { read: async () => null, acquire: async () => true, isOwner: async () => true, publish: async () => { published = true; return true; }, release: async () => {} };
  const result = await protectedResults('offline', people, { store });
  assert.equal(result.status, 'unavailable'); assert.match(result.message, /지역.*한도/);
  assert.equal(f.foodSearches.length, 0); assert.equal(f.http.length, 0); assert.equal(published, false);
  assert.equal(f.attempts(), 12);
});
