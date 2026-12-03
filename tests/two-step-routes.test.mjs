import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextResponse } from 'next/server.js';
import { load, elements, text } from './helpers.mjs';
import * as options from '../src/lib/midpoint/options.ts';
import * as results from '../src/lib/protections/results.ts';
import { privateJson, writeGuard } from '../src/lib/saved-places/http.ts';

const people = [
  { id: 'a', name: 'A', addressLabel: 'x', lat: 37, lng: 127, transportMode: 'car' },
  { id: 'b', name: 'B', addressLabel: 'y', lat: 37.2, lng: 127.2, transportMode: 'transit' },
];
const params = Promise.resolve({ slug: 'room' });
const eta = (id, minutes, estimated = false) => ({ participantId: id, participantName: id.toUpperCase(), transportMode: 'transit', minutes, estimated,
  outbound: { transportMode: 'transit', minutes: minutes / 2, estimated }, homeward: { transportMode: 'transit', minutes: minutes / 2, estimated: false } });
export const regionRows = [
  { id: 'area:2:0', name: '북쪽동 일대', nearStation: '북쪽역', lat: 37.118, lng: 127.1, source: 'area', basis: 'commercial', placeCount: 500, etas: [eta('a', 40), eta('b', 30)], maxMinutes: 40, totalMinutes: 70 },
  { id: 'station:9', name: '남쪽역', lat: 37.08, lng: 127.1, source: 'station', basis: 'station', etas: [eta('a', 50, true), eta('b', 20)], maxMinutes: 50, totalMinutes: 70 },
];

/** Real protections module over an in-memory store; computation and search are counted stubs. */
function setup() {
  const saved = new Map(); let lease = null; const counts = { compute: 0, search: 0, writes: 0 };
  const store = {
    async read(room, fp) { return saved.get(room + fp) ?? null; },
    async acquire(room, _fp, owner) { counts.writes++; if (lease) return false; lease = owner; return true; },
    async isOwner(_room, owner) { return lease === owner; },
    async publish(room, fp, owner, value) { counts.writes++; if (lease !== owner) return false; saved.set(room + fp, value); lease = null; return true; },
    async release(_room, owner) { if (lease === owner) lease = null; },
  };
  let missingRoom = false; let count = 2;
  const deps = {
    '@/lib/midpoint/options': options,
    '@/lib/db/queries': { getRoomBySlug: async () => missingRoom ? null : { id: 'shared-room' }, getRoomPlan: async () => null, listParticipants: async () => people.slice(0, count) },
    '@/lib/protections/results': {
      storedResults: (r, p) => results.storedResults(r, p, { store }),
      storedRestaurants: (r, p, o) => results.storedRestaurants(r, p, { ...o, store }),
      protectedResults: (r, p, o) => results.protectedResults(r, p, { ...o, store, compute: async () => { counts.compute++; return regionRows; } }),
      protectedRestaurants: (r, p, o) => results.protectedRestaurants(r, p, { ...o, store, search: async (region, food) => { counts.search++; return food === '없음' ? [] : [{ id: 'kakao:1', name: '합성 식당', lat: region.lat, lng: region.lng, source: 'restaurant', distanceMeters: 120 }]; } }),
    },
    '@/lib/saved-places/http': { privateJson, writeGuard },
    'next/server': { NextResponse },
  };
  const route = load('../src/app/api/rooms/[slug]/results/route.ts', deps);
  const get = q => route.GET(new Request('https://local/api' + q, { headers: { 'next-router-prefetch': '1' } }), { params });
  const post = (body, headers = { origin: 'https://local', 'content-type': 'application/json' }) => route.POST(new Request('https://local/api', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }), { params });
  return { get, post, counts, setMissing: () => { missingRoom = true; }, setCount: n => { count = n; } };
}

test('GET is read-only for regions and restaurants, including legacy kind and refresh flags', async () => {
  const f = setup();
  for (const q of ['', '?kind=station', '?kind=restaurant&food=한식', '?refresh=1', '?recalculate=1']) {
    const response = await f.get(q);
    assert.equal(response.status, 200, q); assert.equal((await response.json()).status, 'missing');
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  assert.equal((await f.get('?region=area:2:0')).status, 409, 'no saved regions yet');
  assert.deepEqual(f.counts, { compute: 0, search: 0, writes: 0 });
});

test('POST calculate stores regions once; region query validates against the stored snapshot', async () => {
  const f = setup();
  const first = await f.post({ action: 'calculate' });
  assert.equal(first.status, 200); assert.equal((await first.json()).candidates.length, 2);
  await f.post({ action: 'calculate', kind: 'restaurant' });
  assert.equal(f.counts.compute, 1, 'saved regions are reused; legacy kind is ignored');
  assert.equal((await f.get('?region=area:9:9')).status, 404);
  for (const q of ['?region=kakao:1', '?region=area:2:0&region=station:9', '?region=area:2:0&food=' + 'a'.repeat(41), '?region=area:2:0&food=%0A']) {
    assert.equal((await f.get(q)).status, 400, q);
  }
  const missing = await (await f.get('?region=area:2:0')).json();
  assert.equal(missing.status, 'missing'); assert.equal(missing.region.id, 'area:2:0');
  assert.equal(f.counts.search, 0);
});

test('POST restaurants searches once per region+food, never routes, and reuses the snapshot', async () => {
  const f = setup();
  await f.post({ action: 'calculate' });
  const writes = f.counts.writes;
  assert.equal((await f.post({ action: 'restaurants', region: 'area:9:9' })).status, 404);
  assert.equal((await f.post({ action: 'restaurants' })).status, 400);
  assert.equal(f.counts.writes, writes);
  const first = await f.post({ action: 'restaurants', region: 'area:2:0', food: ' 한식 ' });
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.status, 'ready'); assert.equal(body.restaurants[0].name, '합성 식당'); assert.equal(body.food, '한식');
  assert.equal((await (await f.post({ action: 'restaurants', region: 'area:2:0', food: '한식' })).json()).status, 'cached');
  assert.equal((await (await f.get('?region=area:2:0&food=한식')).json()).status, 'cached');
  assert.equal(f.counts.search, 1); assert.equal(f.counts.compute, 1);
  const empty = await (await f.post({ action: 'restaurants', region: 'station:9', food: '없음' })).json();
  assert.equal(empty.status, 'ready'); assert.deepEqual(empty.restaurants, []);
});

test('POST rejects cross-origin, malformed, mixed and oversize bodies before any work', async () => {
  const f = setup();
  assert.equal((await f.post({ action: 'calculate' }, { origin: 'https://evil', 'content-type': 'application/json' })).status, 403);
  for (const body of [{}, { action: 'refresh' }, { action: 'calculate', region: 'area:0:0' }, { action: 'calculate', kind: 'cafe' },
    { action: 'restaurants', region: 'area:0:0', food: ['a', 'b'] }, { action: 'restaurants', region: 'area:0:0', food: 'a'.repeat(41) },
    { action: 'calculate', owner: 'forged' }, 'invalid', ' '.repeat(9000)]) {
    assert.equal((await f.post(body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(f.counts, { compute: 0, search: 0, writes: 0 });
  f.setCount(1); assert.equal((await f.post({ action: 'calculate' })).status, 409);
  f.setMissing(); assert.equal((await f.post({ action: 'calculate' })).status, 404);
  assert.equal(f.counts.compute, 0);
});

/** Results page over stubbed stored lookups. */
function page({ regions = { status: 'missing', candidates: [] }, restaurants = { status: 'missing', restaurants: [] } } = {}) {
  const calls = [];
  const deps = {
    '@/lib/midpoint/options': options,
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r', name: '합성 모임' }), getRoomPlan: async () => null, listParticipants: async () => people },
    '@/lib/protections/results': {
      storedResults: async () => { calls.push('regions'); return regions; },
      storedRestaurants: async (_r, _p, o) => { calls.push(['restaurants', o.region, o.food]); return typeof restaurants === 'function' ? restaurants(o) : restaurants; },
    },
    '@/components/KakaoMap': { KakaoMap: 'map' },
    '@/components/RestaurantFinder': { RestaurantFinder: 'finder' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } },
  };
  const Page = load('../src/app/room/[slug]/results/page.tsx', deps).default;
  return { calls, render: search => Page({ params, searchParams: Promise.resolve(search ?? {}) }) };
}
const cached = { status: 'cached', candidates: regionRows, computedAt: '2026-12-02T03:04:00.000Z' };
const visible = node => { if (!node || typeof node !== 'object') return text(node); if (Array.isArray(node)) return node.map(visible).join(''); if (typeof node.type === 'function') return visible(node.type(node.props)); if (node.type === 'details') return text([node.props.children].flat()[0] ?? ''); return visible(node.props?.children); };

test('missing regions: one explicit step-1 action, no map, no restaurant lookup', async () => {
  const p = page();
  const tree = await p.render({ kind: 'station' });
  assert.match(visible(tree), /아직 만날 지역을 찾지 않았어요/);
  const calc = elements(tree).filter(n => n.type === 'calculate-results');
  assert.equal(calc.length, 1); assert.equal(calc[0].props.hasSavedResult, false);
  assert.equal(elements(tree).some(n => n.type === 'map'), false);
  assert.deepEqual(p.calls, ['regions']);
  assert.doesNotMatch(text(tree), /역 주변|식당 추천/);
});

test('computed regions: cards first with area name, nearby station, longest roundtrip, estimate badge, per-card find action', async () => {
  const p = page({ regions: cached });
  const tree = await p.render({});
  const nodes = elements(tree);
  const shown = visible(tree);
  assert.match(shown, /북쪽동 일대/); assert.match(shown, /북쪽역 근처/); assert.match(shown, /40분/);
  assert.match(shown, /남쪽역/); assert.match(shown, /추정 포함/);
  assert.match(shown, /역을 기준으로/, 'station fallback is labeled');
  const finders = nodes.filter(n => n.type === 'finder');
  assert.deepEqual(finders.map(n => n.props.regionId), ['area:2:0', 'station:9']);
  assert.ok(finders.every(n => n.props.label === '이 지역에서 식당 찾기' && n.props.planId === undefined && n.props.slug === 'room'));
  // Per-person times are collapsed.
  assert.ok(nodes.filter(n => n.type === 'details').some(d => /A/.test(text(d)) && /갈 때/.test(text(d))));
  assert.doesNotMatch(shown, /갈 때/);
  const map = nodes.find(n => n.type === 'map');
  assert.ok(map); assert.equal(map.props.regions.length, 2); assert.equal(map.props.restaurants.length, 0);
  assert.ok(nodes.findIndex(n => n.type === 'finder') < nodes.findIndex(n => n.type === 'map'), 'cards before map');
  assert.deepEqual(p.calls, ['regions']);
  assert.match(text(tree), /2026년 12월 2일/);
  assert.doesNotMatch(text(tree), /[·•]/);
});

test('region selected: restaurant list with distance, category, address, phone and safe Kakao link; map adds restaurants', async () => {
  const list = [{ id: 'kakao:1', name: '온 식당 서울 지점', source: 'restaurant', category: '음식점 > 한식', roadAddress: '서울 도로 1', phone: '02-123', placeUrl: 'https://place.map.kakao.com/1', distanceMeters: 230, lat: 37.1, lng: 127.1, regionId: 'area:2:0' },
    { id: 'kakao:2', name: '위험 링크', source: 'restaurant', placeUrl: 'javascript:alert(1)', distanceMeters: 1000, lat: 37.1, lng: 127.1, regionId: 'area:2:0' }];
  const p = page({ regions: cached, restaurants: o => ({ status: 'cached', restaurants: list, region: regionRows[0], food: o.food, computedAt: '2026-12-02T05:00:00.000Z' }) });
  const tree = await p.render({ region: 'area:2:0', food: ' 한식 ' });
  const shown = text(tree);
  for (const value of ['온 식당 서울 지점', '음식점 > 한식', '서울 도로 1', '02-123', '지역 중심에서 약 230m', '지역 중심에서 약 1km']) assert.ok(shown.includes(value), value);
  const links = elements(tree).filter(n => n.type === 'a' && n.props.target === '_blank');
  assert.deepEqual(links.map(n => n.props.href), ['https://place.map.kakao.com/1']);
  assert.match(links[0].props.rel, /noopener/);
  assert.deepEqual(p.calls, ['regions', ['restaurants', 'area:2:0', '한식']]);
  const map = elements(tree).find(n => n.type === 'map');
  assert.equal(map.props.restaurants.length, 2); assert.equal(map.props.selectedRegionId, 'area:2:0');
  const form = elements(tree).find(n => n.type === 'finder' && n.props.withFoodInput);
  assert.equal(form.props.regionId, 'area:2:0'); assert.equal(form.props.food, '한식');
  const listSection = elements(tree).find(n => n.type === 'section' && n.props['aria-label'] === '선택한 지역의 식당');
  assert.doesNotMatch(text(listSection), /평점|영업시간|가격/);
  assert.equal(elements(tree).find(n => n.props?.['aria-current'] === 'true')?.props['aria-current'], 'true');
});

test('region selected without a saved search shows the find action; empty search shows a clear empty state', async () => {
  let tree = await page({ regions: cached, restaurants: { status: 'missing', restaurants: [], region: regionRows[1] } }).render({ region: 'station:9' });
  assert.match(text(tree), /남쪽역 식당/);
  assert.ok(elements(tree).some(n => n.type === 'finder' && n.props.withFoodInput && n.props.regionId === 'station:9'));
  assert.doesNotMatch(text(tree), /찾지 못했어요/);
  tree = await page({ regions: cached, restaurants: { status: 'cached', restaurants: [], region: regionRows[1], food: '없음', computedAt: '2026-12-02T05:00:00.000Z' } }).render({ region: 'station:9', food: '없음' });
  assert.match(text(tree), /1km 안에서.*식당을 찾지 못했어요/);
});

test('unknown or invalid region queries 404 or show a validation message without lookups', async () => {
  const p = page({ regions: cached, restaurants: { status: 'unknown-region', restaurants: [] } });
  await assert.rejects(p.render({ region: 'area:9:9' }), /404/);
  const bad = page({ regions: cached });
  assert.match(text(await bad.render({ region: 'kakao:1' })), /지역 또는 음식 키워드를 확인해 주세요/);
  assert.match(text(await bad.render({ region: ['area:2:0', 'station:9'] })), /확인해 주세요/);
  assert.deepEqual(bad.calls, []);
});

test('storage errors: regions unavailable keeps no calculation button; restaurant errors keep region cards', async () => {
  let tree = await page({ regions: { status: 'unavailable', candidates: [] } }).render({});
  assert.match(text(tree), /불러오지 못했어요/);
  assert.equal(elements(tree).filter(n => n.type === 'calculate-results').length, 0);
  tree = await page({ regions: cached, restaurants: { status: 'unavailable', restaurants: [] } }).render({ region: 'area:2:0' });
  assert.match(text(tree), /북쪽동 일대/); assert.match(text(tree), /식당 목록을 불러오지 못했어요/);
});

test('saved regions offer a collapsed recalculation; legacy snapshots show the find state', async () => {
  const tree = await page({ regions: cached }).render({});
  const recalc = elements(tree).find(n => n.type === 'calculate-results');
  assert.equal(recalc.props.hasSavedResult, true);
  assert.ok(elements(tree).some(n => n.type === 'details' && elements(n).includes(recalc)));
});
