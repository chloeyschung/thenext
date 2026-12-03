import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, text } from './helpers.mjs';
import { NextResponse } from 'next/server.js';
import * as results from '../src/lib/protections/results.ts';
import * as candidateOptions from '../src/lib/midpoint/options.ts';
import { privateJson, writeGuard } from '../src/lib/saved-places/http.ts';
const people = [
  { id: 'a', name: 'A', addressLabel: 'x', lat: 37, lng: 127, transportMode: 'car' },
  { id: 'b', name: 'B', addressLabel: 'y', lat: 38, lng: 128, transportMode: 'transit' },
];
const params = Promise.resolve({ slug: 'room' });
function setup() {
  let cache = null; let down = false; let computations = 0; let writes = 0; let missingRoom = false; let count = 2;
  const store = {
    async read() { if (down) throw Error('DB'); return cache; },
    async acquire() { writes++; return true; }, async isOwner() { return true; },
    async publish(_r, _f, _o, value) { writes++; cache = value; return true; }, async release() { writes++; },
  };
  const deps = {
    '@/lib/midpoint/options': candidateOptions,
    '@/lib/db/queries': { getRoomBySlug: async () => missingRoom ? null : ({ id: 'shared-room' }), listParticipants: async () => people.slice(0, count) },
    '@/lib/protections/results': {
      storedResults: (r,p,o) => results.storedResults(r,p,{...o,store}),
      protectedResults: (r,p,o) => results.protectedResults(r,p,{...o,store,compute: async () => { computations++; return []; }}),
      storedRestaurants: (r,p,o) => results.storedRestaurants(r,p,{...o,store}),
      protectedRestaurants: () => assert.fail('no restaurant search in this test'),
    },
    '@/lib/saved-places/http': { privateJson, writeGuard },
    '@/components/CalculateResults': { CalculateResults: 'calculate-results' },
    '@/components/KakaoMap': { KakaoMap: 'map' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } }, 'next/server': { NextResponse },
  };
  return { route: load('../src/app/api/rooms/[slug]/results/route.ts', deps), page: load('../src/app/room/[slug]/results/page.tsx', deps).default,
    counts: () => ({ computations, writes }), setDown: () => { down = true; }, setMissing: () => { missingRoom = true; }, setCount: n => { count = n; } };
}

test('GET API and server page never compute/write even missing, expired, prefetch, or refresh flags', async () => {
  const f = setup();
  for (const query of ['', '?refresh=1', '?recalculate=true', '?kind=station&refresh=1']) {
    const response = await f.route.GET(new Request('https://local/api'+query, { headers: { 'next-router-prefetch': '1' } }), { params });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'missing');
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.match(text(await f.page({ params, searchParams: Promise.resolve({ refresh: '1' }) })), /아직 만날 지역을 찾지 않았어요/);
  }
  assert.deepEqual(f.counts(), { computations: 0, writes: 0 });
  f.setDown();
  assert.equal((await f.route.GET(new Request('https://local/api'), { params })).status, 503);
  assert.match(text(await f.page({ params })), /불러오지 못했어요/);
  assert.deepEqual(f.counts(), { computations: 0, writes: 0 });
});

test('POST calculation requires explicit intent, same-origin JSON, bounded valid options; guest slug access is retained', async () => {
  const f = setup();
  const post = (body, headers = { origin: 'https://local', 'content-type': 'application/json' }) => f.route.POST(new Request('https://local/api', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }), { params });
  assert.equal(typeof f.route.POST, 'function');
  assert.equal((await post({ action: 'calculate' }, { origin: 'https://evil', 'content-type': 'application/json' })).status, 403);
  assert.equal((await post({ action: 'calculate' }, { 'content-type': 'application/json' })).status, 403);
  assert.equal((await post({ action: 'calculate' }, { origin: 'https://local', 'content-type': 'text/plain' })).status, 415);
  for (const body of [{}, { action: 'refresh' }, { action: 'calculate', kind: 'cafe' }, { action: 'calculate', food: '한식' }, { action: 'restaurants', region: 'area:0:0', food: 'a'.repeat(41) }, { action: 'restaurants', region: ['area:0:0'] }, { action: 'calculate', owner: 'forged' }, 'invalid', ' '.repeat(9000)]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.deepEqual(f.counts(), { computations: 0, writes: 0 });
  const first = await post({ action: 'calculate', kind: 'restaurant' });
  assert.equal(first.status, 200); assert.equal((await first.json()).status, 'ready');
  await post({ action: 'calculate' }); assert.equal(f.counts().computations, 1);
  await post({ action: 'recalculate' }); assert.equal(f.counts().computations, 2);
  await f.route.GET(new Request('https://local/api?refresh=1'), { params }); await f.page({ params });
  assert.equal(f.counts().computations, 2);
  f.setCount(1); assert.equal((await post({ action: 'calculate' })).status, 409);
  f.setMissing(); assert.equal((await post({ action: 'calculate' })).status, 404);
});
