import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as results from '../src/lib/protections/results.ts';

const people = [
  { id: 'a', name: 'A', addressLabel: 'one', lat: 37, lng: 127, transportMode: 'transit' },
  { id: 'b', name: 'B', addressLabel: 'two', lat: 38, lng: 128, transportMode: 'car' },
];

test('stored lookup is strictly read-only on missing results and DB failures', async () => {
  let reads = 0;
  const store = new Proxy({ async read() { reads++; return null; } }, { get(target, key) {
    if (key in target) return target[key];
    return () => { assert.fail('lookup attempted write/compute: ' + String(key)); };
  } });
  const result = await results.storedResults('room', people, { store });
  assert.equal(result.status, 'missing');
  assert.deepEqual(result.candidates, []);
  assert.equal(reads, 1);
  assert.equal((await results.storedResults('room', people, { store: { read: async () => { throw Error('db'); } } })).status, 'unavailable');
});

export function durableStore() {
  const saved = new Map(); let lease; let now = Date.parse('2026-11-30T00:00:00Z');
  return {
    advance(ms) { now += ms; },
    async read(room, fp) { return saved.get(room + fp) ?? null; },
    async acquire(room, _fp, owner) { if (lease && lease.until > now) return false; lease = { room, owner, until: now + 180000 }; return true; },
    async isOwner(room, owner) { return lease?.room === room && lease.owner === owner && lease.until > now + 10000; },
    async publish(room, fp, owner, value) { if (!lease || lease.room !== room || lease.owner !== owner || lease.until <= now) return false; saved.set(room + fp, value); return true; },
    async release(room, owner) { if (lease?.room === room && lease.owner === owner) lease = null; },
  };
}

test('saved results include computedAt, survive ten minutes, and reuse condition A after B', async () => {
  const store = durableStore(); let calls = 0;
  const compute = async () => { calls++; return []; };
  const other = people.map(p => ({ ...p, lat: p.lat + 0.01 }));
  const a = await results.protectedResults('r', people, { store, compute });
  assert.ok(Number.isFinite(Date.parse(a.computedAt)), 'actual completion timestamp missing');
  await results.protectedResults('r', other, { store, compute });
  store.advance(600001);
  const hit = await results.storedResults('r', people, { store });
  assert.equal(hit.status, 'cached'); assert.equal(hit.computedAt, a.computedAt);
  assert.deepEqual(hit.candidates, []);
  assert.equal((await results.protectedResults('r', people, { store, compute })).status, 'cached');
  assert.equal(calls, 2);
});

test('only explicit recalculate replaces matching result; failed recalculation retains the old snapshot', async () => {
  const store = durableStore(); let calls = 0;
  const compute = async () => { calls++; return []; };
  const first = await results.protectedResults('r', people, { store, compute });
  const second = await results.protectedResults('r', people, { store, compute, recalculate: true });
  assert.equal(second.status, 'ready'); assert.equal(calls, 2);
  const failed = await results.protectedResults('r', people, { store, recalculate: true, compute: async () => { throw Error('provider'); } });
  assert.equal(failed.status, 'unavailable');
  const retained = await results.storedResults('r', people, { store });
  assert.equal(retained.computedAt, second.computedAt); assert.deepEqual(retained.candidates, second.candidates);
  assert.equal(first.status, 'ready');
});
