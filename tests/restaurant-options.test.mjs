import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { load } from './helpers.mjs';
import * as optionsModule from '../src/lib/midpoint/options.ts';
import { calculationFingerprint, protectedResults } from '../src/lib/protections/results.ts';
const people = [{ id: 'a', name: 'A', addressLabel: 'x', lat: 37.5, lng: 127, transportMode: 'car' }];

test('fingerprint normalizes default kind, separates station, and invalidates old roundtrip-v3 cache', async () => {
  const base = calculationFingerprint(people, 'tmap');
  assert.equal(base, calculationFingerprint(people, 'tmap', { kind: 'restaurant' }));
  assert.notEqual(base, calculationFingerprint(people, 'tmap', { kind: 'station' }));
  const exact = [['a', 'A', 'x', 37.5, 127, 'car', 'x', 37.5, 127, 'car']];
  const old = createHash('sha256').update(JSON.stringify(['roundtrip-v3', 'tmap', exact])).digest('hex');
  assert.notEqual(base, old);
});

test('protected computation forwards normalized kind and kind changes miss a shared cache', async () => {
  let cache; const calls = [];
  const store = { read: async (_r, fp) => cache?.fp === fp ? cache.value : null, acquire: async () => true, isOwner: async () => true, publish: async (_r, fp, _o, value) => { cache = { fp, value }; return true; }, release: async () => {} };
  const compute = async (_p, options) => { calls.push(options); return []; };
  assert.equal((await protectedResults('r', people, { store, compute })).status, 'ready');
  assert.deepEqual(calls, [{ kind: 'restaurant' }]);
  assert.equal((await protectedResults('r', people, { store, compute, kind: 'restaurant' })).status, 'cached');
  assert.equal((await protectedResults('r', people, { store, compute, kind: 'station' })).status, 'ready');
  assert.deepEqual(calls[1], { kind: 'station' });
});

test('compute passes kind to only one candidate stage, preserves complete restaurant identity and both directional routes', async () => {
  const kinds = []; const routes = [];
  const candidate = { id: 'kakao:1', name: '온 식당 서울 지점', source: 'restaurant', lat: 37.51, lng: 127.01, category: '음식점', phone: '02-123' };
  const { computeMidpoint } = load('../src/lib/midpoint/compute.ts', {
    './options': optionsModule,
    '../geo': { centroid: () => ({ lat: 37.5, lng: 127 }), haversineKm: () => 1 },
    '../kakao/mobility': { getDrivingMinutes: async (a, b) => { routes.push([a, b]); return 10; } },
    '../transit': { getTransitMinutes: async () => 20 },
    './candidates': { generateCandidates: async (_c, options) => { kinds.push(options.kind); return [candidate]; } },
    './regions': { REGION_CAP: 3, SELECTED_REGION_CAP: 2, RegionSelectionError: Error,
      proposeRegions: async () => { kinds.push('regions'); return [{ id: 'kakao:r', name: '지역역', source: 'station', lat: 37.5, lng: 127 }]; },
      restaurantsInRegions: async (regions, food) => { kinds.push(['restaurant', regions.map(r => r.id), food]); return [candidate]; } },
    './score': { rankCandidates: (groups) => groups.map(g => ({ ...g.candidate, etas: g.etas })) },
    '../homeward': { homewardPlan: p => ({ homeLat: p.lat + 1, homeLng: p.lng + 1, returnTransportMode: 'car' }) },
    '../protections/execution': { execution: { getStore: () => undefined, run: (_s, fn) => fn() } },
  });
  const result = await computeMidpoint(people, { kind: 'restaurant', food: '한식' });
  assert.deepEqual(kinds, ['regions', ['restaurant', ['kakao:r'], '한식']]); assert.equal(routes.length, 4);
  assert.equal(routes[2][1].id, 'kakao:1'); assert.equal(routes[3][0].id, 'kakao:1');
  assert.equal(routes[3][1].lat, 38.5);
  assert.equal(result[0].name, candidate.name); assert.equal(result[0].phone, candidate.phone);
  assert.equal(result[0].etas[0].minutes, 20);
  await computeMidpoint(people, { kind: 'station' }); assert.equal(kinds.at(-1), 'station'); assert.equal(kinds.length, 3);
});

test('normalized kind rejects invalid runtime inputs before provider work', () => {
  assert.deepEqual(optionsModule.normalizeCandidateOptions(), { kind: 'restaurant' });
  assert.equal(optionsModule.parseCandidateKind(['restaurant', 'station']), undefined);
  for (const kind of ['', 'cafe', 'Restaurant', ['restaurant']]) {
    assert.throws(() => optionsModule.normalizeCandidateOptions({ kind }), /추천 종류/);
  }
});

test('empty restaurant computation stays empty with clear message on ready and cached results', async () => {
  let cached;
  const store = { read: async () => cached ?? null, acquire: async () => true, isOwner: async () => true, publish: async (_r, _f, _o, value) => { cached = value; return true; }, release: async () => {} };
  const first = await protectedResults('empty', people, { store, compute: async () => [] });
  assert.equal(first.status, 'ready'); assert.deepEqual(first.candidates, []);
  assert.match(first.message, /식당을 찾지 못했어요/);
  const hit = await protectedResults('empty', people, { store, compute: async () => { throw Error('cache must avoid all provider work'); } });
  assert.equal(hit.status, 'cached'); assert.equal(hit.message, first.message);
});
