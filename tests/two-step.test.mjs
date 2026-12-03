import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { computeMidpoint } from '../src/lib/midpoint/compute.ts';
import * as options from '../src/lib/midpoint/options.ts';
import { restaurantsNearRegion, REGION_CAP } from '../src/lib/midpoint/regions.ts';
import * as results from '../src/lib/protections/results.ts';
import { protectionStore } from '../src/lib/protections/store.ts';

const people = [
  { id: 'a', name: 'A', addressLabel: 'x', lat: 37.48, lng: 126.99, transportMode: 'transit', homeLat: 37.52, homeLng: 127.01, returnTransportMode: 'transit' },
  { id: 'b', name: 'B', addressLabel: 'y', lat: 37.52, lng: 127.01, transportMode: 'transit', homeLat: 37.48, homeLng: 126.99, returnTransportMode: 'car' },
];
const provider = process.env.TRANSIT_PROVIDER === 'odsay' ? 'odsay' : 'tmap';

/** Dense FD6 cells: center (0,0) 300, north (+2,0) 500, south (-2,0) 200; everything else sparse. */
function providers(t, { limit = Infinity, minutes = () => 30 } = {}) {
  process.env.TMAP_APP_KEY = 'offline'; process.env.KAKAO_REST_API_KEY = 'offline'; delete process.env.TRANSIT_PROVIDER;
  const counts = { reserve: 0, tmap: 0, car: 0, rect: 0, name: 0, sw8: 0, fd6Radius: 0 };
  t.mock.method(protectionStore, 'reserve', async () => ++counts.reserve <= limit);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'dapi.kakao.com') {
      if (u.pathname.endsWith('coord2regioncode.json')) { counts.name++; return Response.json({ documents: [{ region_type: 'H', region_3depth_name: `합성${counts.name}동` }] }); }
      if (u.searchParams.get('category_group_code') === 'SW8') { counts.sw8++; return Response.json({ documents: [] }); }
      if (u.searchParams.get('rect')) {
        counts.rect++;
        const [w, s, e, n] = u.searchParams.get('rect').split(',').map(Number);
        const i = Math.round(((s + n) / 2 - 37.5) * 111);
        const mid = Math.abs((w + e) / 2 - 127) < 0.005;
        const total = !mid ? 4 : i === 0 ? 300 : i === 2 ? 500 : i === -2 ? 200 : 4;
        return Response.json({ meta: { total_count: total }, documents: [] });
      }
      counts.fd6Radius++; return Response.json({ documents: [] });
    }
    if (u.hostname === 'apis-navi.kakaomobility.com') { counts.car++; return Response.json({ routes: [{ result_code: 0, summary: { duration: 20 * 60 } }] }); }
    assert.equal(u.href, 'https://apis.openapi.sk.com/transit/routes/sub');
    counts.tmap++;
    const body = JSON.parse(init.body);
    return Response.json({ metaData: { plan: { itineraries: [{ totalTime: minutes(body) * 60 }] } } });
  });
  return counts;
}

test('step 1 routes only the proposed regions: TMAP <= 2 x N x 3 and no restaurant searches', async t => {
  const counts = providers(t, { minutes: body => Number(body.endY) > 37.51 || Number(body.startY) > 37.51 ? 15 : 40 });
  // Centroid of all origins/homes is (37.5, 127): grid is centered there.
  const ranked = await computeMidpoint(people);
  assert.equal(ranked.length, 3);
  assert.ok(ranked.every(r => r.source === 'area' && r.basis === 'commercial'));
  // Each participant: 1 transit outbound per region + (A transit / B car) homeward.
  assert.equal(counts.tmap, 3 * 3); assert.equal(counts.car, 3);
  assert.ok(counts.tmap <= 2 * people.length * REGION_CAP);
  assert.equal(counts.fd6Radius, 0, 'no restaurant search in step 1');
  assert.ok(counts.rect + counts.name + counts.sw8 <= 27);
  // Minimax roundtrip, then total; ties deterministic.
  const keys = ranked.map(r => [r.maxMinutes, r.totalMinutes]);
  assert.deepEqual(keys, keys.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]));
  assert.equal(ranked[0].id, 'area:2:0');
});

test('step 1 TMAP reservations equal exactly 2N per region for all-transit groups (6N at three regions)', async t => {
  const counts = providers(t);
  const transit = people.map(p => ({ ...p, returnTransportMode: 'transit' }));
  await computeMidpoint(transit);
  assert.equal(counts.reserve, 6 * transit.length);
  assert.equal(counts.tmap, 6 * transit.length);
});

test('all-estimated regions stop with a quota message and never publish, keeping older cards', async t => {
  const counts = providers(t, { limit: 0 });
  let published = 0; const old = { candidates: [{ id: 'area:0:0', name: '예전 지역', etas: [], maxMinutes: 1, totalMinutes: 1 }], computedAt: '2026-12-01T00:00:00.000Z' };
  const store = { read: async () => old, acquire: async () => true, isOwner: async () => true, publish: async () => { published++; return true; }, release: async () => {} };
  const result = await results.protectedResults('plan', people.map(p => ({ ...p, returnTransportMode: 'transit' })), { store, recalculate: true });
  assert.equal(result.status, 'unavailable'); assert.match(result.message, /한도/);
  assert.equal(published, 0); assert.equal(counts.tmap, 0); assert.equal(counts.fd6Radius, 0);
});

test('policy version bump: old station/restaurant fingerprints never match; kind no longer splits results', () => {
  assert.match(options.CANDIDATE_POLICY_VERSION, /commercial/);
  const fp = results.calculationFingerprint(people, provider);
  const exact = people.map(p => [p.id, p.name, p.addressLabel, p.lat, p.lng, p.transportMode, p.homeAddressLabel ?? p.addressLabel, p.homeLat ?? p.lat, p.homeLng ?? p.lng, p.returnTransportMode ?? p.transportMode])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  for (const kind of ['restaurant', 'station']) {
    const old = createHash('sha256').update(JSON.stringify(['roundtrip-v3', 'candidates-v2-regions3-top2-fd6-1km-food', { kind }, provider, exact])).digest('hex');
    assert.notEqual(fp, old);
  }
  assert.notEqual(fp, results.calculationFingerprint(people.map(p => ({ ...p, homeLat: 35 })), provider));
  assert.equal(fp, results.calculationFingerprint([...people].reverse(), provider));
});

test('food and region query parsing: normalized, bounded, arrays and unknown formats fail closed', () => {
  assert.deepEqual(options.parseResultsQuery({}), {});
  assert.deepEqual(options.parseResultsQuery({ kind: 'station' }), {}, 'legacy kind links still open');
  assert.deepEqual(options.parseResultsQuery({ food: '한식' }), {}, 'food without a region is ignored');
  assert.deepEqual(options.parseResultsQuery({ region: 'area:2:-1', food: '  한식   국수 ' }), { region: 'area:2:-1', food: '한식 국수' });
  assert.deepEqual(options.parseResultsQuery({ region: 'station:123', food: '  ' }), { region: 'station:123' });
  assert.deepEqual(options.parseResultsQuery({ region: 'centroid' }), { region: 'centroid' });
  for (const query of [{ region: ['area:0:0', 'area:1:0'] }, { region: 'kakao:1' }, { region: 'area:0:0;drop' }, { region: '' },
    { region: 'area:0:0', food: 'a'.repeat(41) }, { region: 'area:0:0', food: ['한식', '중식'] }, { region: 'area:0:0', food: '한식\n국수' }]) {
    assert.equal(options.parseResultsQuery(query), undefined, JSON.stringify(query));
  }
});

test('restaurant list: one Kakao FD6 call within 1 km of the region center, distance shown, no routing', async t => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  const urls = [];
  const reserve = t.mock.method(protectionStore, 'reserve', async () => assert.fail('step 2 must not reserve TMAP'));
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url); urls.push(u); assert.equal(u.hostname, 'dapi.kakao.com');
    return Response.json({ documents: [
      { id: '2', place_name: '두번째 식당', category_group_code: 'FD6', category_name: '음식점 > 한식', phone: '02-1', x: '127.003', y: '37.5', distance: '264' },
      { id: '1', place_name: '첫 식당', category_group_code: 'FD6', x: '127.001', y: '37.5', distance: '88' },
      { id: '3', place_name: '거리없음', category_group_code: 'FD6', x: '127', y: '37.5009' },
      { id: '4', place_name: '카페', category_group_code: 'CE7', x: '127', y: '37.5' },
    ] });
  });
  const region = { id: 'area:0:0', name: '합성동 일대', lat: 37.5, lng: 127, source: 'area' };
  const list = await restaurantsNearRegion(region, '한식');
  assert.equal(urls.length, 1);
  assert.equal(urls[0].pathname, '/v2/local/search/keyword.json');
  assert.deepEqual(['query', 'category_group_code', 'x', 'y', 'radius'].map(k => urls[0].searchParams.get(k)), ['한식', 'FD6', '127', '37.5', '1000']);
  assert.deepEqual(list.map(r => [r.id, r.distanceMeters]), [['kakao:1', 88], ['kakao:3', 100], ['kakao:2', 264]]);
  assert.ok(list.every(r => r.regionId === 'area:0:0' && !('etas' in r)));
  assert.equal(reserve.mock.callCount(), 0);
});

function memoryStore() {
  const saved = new Map(); let lease = null; const log = [];
  return {
    saved, log,
    async read(room, fp) { log.push('read'); return saved.get(room + '|' + fp) ?? null; },
    async acquire(room, _fp, owner) { log.push('acquire'); if (lease) return false; lease = { room, owner }; return true; },
    async isOwner(room, owner) { return lease?.room === room && lease.owner === owner; },
    async publish(room, fp, owner, value) { log.push('publish'); if (lease?.owner !== owner) return false; saved.set(room + '|' + fp, value); lease = null; return true; },
    async release(room, owner) { if (lease?.owner === owner) lease = null; },
  };
}
const regionsSnapshot = { candidates: [
  { id: 'area:2:0', name: '북쪽동 일대', lat: 37.518, lng: 127, source: 'area', basis: 'commercial', etas: [], maxMinutes: 30, totalMinutes: 60 },
  { id: 'station:9', name: '남쪽역', lat: 37.482, lng: 127, source: 'station', basis: 'station', etas: [], maxMinutes: 40, totalMinutes: 70 },
], computedAt: '2026-12-02T00:00:00.000Z', options: { step: 'regions' } };

test('restaurant search validates the region against the saved snapshot and reuses its own snapshot', async t => {
  const store = memoryStore();
  let searches = 0; const searched = [];
  const search = async (region, food) => { searches++; searched.push([region.id, region.lat, food]); return [{ id: 'kakao:1', name: '식당', lat: region.lat, lng: region.lng, source: 'restaurant', distanceMeters: 10 }]; };
  t.mock.method(protectionStore, 'reserve', async () => assert.fail('no TMAP in step 2'));
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no provider call with an injected search'));

  assert.equal((await results.protectedRestaurants('plan', people, { region: 'area:2:0', store, search })).status, 'no-regions');
  store.saved.set('plan|' + results.calculationFingerprint(people, provider), regionsSnapshot);
  assert.equal((await results.protectedRestaurants('plan', people, { region: 'area:9:9', store, search })).status, 'unknown-region');
  assert.equal(searches, 0);

  const first = await results.protectedRestaurants('plan', people, { region: 'area:2:0', food: ' 한식 ', store, search });
  assert.equal(first.status, 'ready'); assert.equal(first.restaurants.length, 1); assert.ok(first.computedAt);
  assert.deepEqual(searched, [['area:2:0', 37.518, '한식']]);
  const again = await results.protectedRestaurants('plan', people, { region: 'area:2:0', food: '한식', store, search });
  assert.equal(again.status, 'cached'); assert.equal(searches, 1);
  // GET-style lookup is read-only even on a miss.
  const readOnly = new Proxy(store, { get(target, key) { if (['acquire', 'publish', 'release', 'isOwner'].includes(key)) return () => assert.fail('lookup wrote: ' + String(key)); return target[key]; } });
  assert.equal((await results.storedRestaurants('plan', people, { region: 'area:2:0', food: '한식', store: readOnly })).status, 'cached');
  assert.equal((await results.storedRestaurants('plan', people, { region: 'area:2:0', food: '중식', store: readOnly })).status, 'missing');
  assert.equal((await results.storedRestaurants('plan', people, { region: 'station:9', store: readOnly })).status, 'missing');
  assert.equal((await results.storedRestaurants('plan', people, { region: 'area:7:7', store: readOnly })).status, 'unknown-region');
  // Participant edits change the region fingerprint: old restaurant snapshots no longer match.
  assert.equal((await results.storedRestaurants('plan', people.map(p => ({ ...p, lat: p.lat + 0.01 })), { region: 'area:2:0', food: '한식', store: readOnly })).status, 'no-regions');
  // Saved restaurant rows are tagged so they never masquerade as region snapshots.
  const row = [...store.saved.entries()].find(([k]) => k !== 'plan|' + results.calculationFingerprint(people, provider));
  assert.deepEqual(row[1].options, { step: 'restaurants', region: 'area:2:0', food: '한식' });
  assert.equal(searches, 1);
});

test('restaurant search keeps an empty list as a saved result and failures publish nothing', async () => {
  const store = memoryStore();
  store.saved.set('plan|' + results.calculationFingerprint(people, provider), regionsSnapshot);
  const empty = await results.protectedRestaurants('plan', people, { region: 'station:9', store, search: async () => [] });
  assert.equal(empty.status, 'ready'); assert.deepEqual(empty.restaurants, []);
  assert.equal((await results.storedRestaurants('plan', people, { region: 'station:9', store })).status, 'cached');
  const before = store.saved.size;
  const failed = await results.protectedRestaurants('plan', people, { region: 'area:2:0', store, search: async () => { throw Error('offline'); } });
  assert.equal(failed.status, 'unavailable'); assert.equal(store.saved.size, before);
});

test('legacy snapshots (old policy rows) are treated as missing, not crashes', async () => {
  const fpOld = 'legacy-fingerprint';
  const store = { read: async (_r, fp) => fp === fpOld ? { candidates: [{ id: 'kakao:1', name: '예전 식당', regionSelection: {} }], computedAt: '2026-11-30T00:00:00.000Z' } : null };
  assert.equal((await results.storedResults('plan', people, { store })).status, 'missing');
});
