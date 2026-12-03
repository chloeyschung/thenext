import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as results from '../src/lib/protections/results.ts';

const people = [
  { id: 'a', name: 'A', addressLabel: 'one', lat: 37, lng: 127, transportMode: 'transit' },
  { id: 'b', name: 'B', addressLabel: 'two', lat: 38, lng: 128, transportMode: 'car' },
];
const provider = process.env.TRANSIT_PROVIDER === 'odsay' ? 'odsay' : 'tmap';
const snapshot = (options, computedAt, participants = people, source = provider) => ({
  fingerprint: results.calculationFingerprint(participants, source, options),
  options, computedAt, candidates: [],
});

test('room restores latest matching station or food snapshot, including empty computed results, without writes', async () => {
  const station = snapshot({ kind: 'station' }, '2026-12-01T00:00:00Z');
  const food = snapshot({ kind: 'restaurant', food: '한식 & 국수' }, '2026-12-02T00:00:00Z');
  let rows = [station]; let reads = 0;
  const store = new Proxy({ async list() { reads++; return rows; } }, { get(target, key) {
    if (key in target) return target[key];
    return () => assert.fail('selection attempted write/provider: ' + String(key));
  } });
  let selected = await results.roomStoredResults('room', people, { store });
  assert.equal(selected.status, 'cached'); assert.deepEqual(selected.options, { kind: 'station' });
  rows = [food, station]; selected = await results.roomStoredResults('room', people, { store });
  assert.equal(selected.status, 'cached'); assert.deepEqual(selected.options, food.options);
  assert.deepEqual(selected.candidates, []); assert.equal(reads, 2);
});

test('selection revalidates exact current participants, provider, options and timestamp rather than trusting metadata', async () => {
  const valid = snapshot({ kind: 'station' }, '2026-12-01T00:00:00Z');
  const rows = [valid,
    snapshot({ kind: 'restaurant' }, '2026-12-03T00:00:00Z', people.map(p => ({ ...p, homeLat: 35 }))),
    snapshot({ kind: 'restaurant' }, '2026-12-03T00:00:00Z', people, provider === 'tmap' ? 'odsay' : 'tmap'),
    { ...snapshot({ kind: 'restaurant' }, '2026-12-03T00:00:00Z'), options: { kind: 'restaurant', food: '위조' } },
    { ...valid, options: { kind: 'station', food: '한식' } },
    { ...valid, computedAt: 'invalid' },
    ...[42, [], 'restaurant', { kind: 'restaurant', unexpected: true }].map(options => ({
      ...snapshot({ kind: 'restaurant' }, '2026-12-03T00:00:00Z'), options,
    })),
  ];
  const store = { list: async () => rows };
  assert.deepEqual((await results.roomStoredResults('r', people, { store })).options, { kind: 'station' });
  assert.equal((await results.roomStoredResults('r', people.map(p => ({ ...p, lat: 36 })), { store })).status, 'missing');
});

test('legacy options-free station and default snapshots are reusable only by verified fingerprints', async () => {
  const legacy = { ...snapshot({ kind: 'station' }, '2026-12-01T00:00:00Z'), options: null };
  const store = { list: async () => [legacy] };
  assert.deepEqual((await results.roomStoredResults('r', people, { store })).options, { kind: 'station' });
  legacy.fingerprint = 'untrusted';
  assert.equal((await results.roomStoredResults('r', people, { store })).status, 'missing');
  legacy.fingerprint = results.calculationFingerprint(people, provider, { kind: 'restaurant' });
  assert.deepEqual((await results.roomStoredResults('r', people, { store })).options, { kind: 'restaurant' });
});

test('selection fails closed on storage errors and calculations publish normalized options additively', async () => {
  assert.equal((await results.roomStoredResults('r', people, { store: { list: async () => { throw Error('db'); } } })).status, 'unavailable');
  let published;
  const store = { read: async () => null, acquire: async () => true, release: async () => {}, publish: async (_r,_fp,_owner,value) => { published = value; return true; } };
  assert.equal((await results.protectedResults('r', people, { kind: 'restaurant', food: ' 한식  국수 ', store, compute: async () => [] })).status, 'ready');
  assert.deepEqual(published.options, { kind: 'restaurant', food: '한식 국수' });
});
