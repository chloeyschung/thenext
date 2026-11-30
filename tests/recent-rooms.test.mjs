import assert from 'node:assert/strict';
import { test } from 'node:test';

test('guest recent rooms survive reload, dedupe and store only slug/name/time, never submitted origins', async () => {
  const { rememberRoom, readRecentRooms, RECENT_ROOMS_KEY } = await import('../src/lib/meetings/recent.ts');
  const entries = new Map(); const storage = { getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, v), removeItem: k => entries.delete(k) };
  const now = 1800000000000;
  assert.equal(rememberRoom({ slug: 'aB234xyz', name: '<img src=x onerror=alert(1)>', lat: 37.5, addressLabel: 'PRIVATE' }, storage, now), true);
  assert.deepEqual(readRecentRooms(storage, now + 1), [{ slug: 'aB234xyz', name: '<img src=x onerror=alert(1)>', visitedAt: now }]);
  assert.doesNotMatch(entries.get(RECENT_ROOMS_KEY), /PRIVATE|lat|address/);
  rememberRoom({ slug: 'aB234xyz', name: '갱신' }, storage, now + 2);
  assert.equal(readRecentRooms(storage, now + 3).length, 1);
  assert.equal(readRecentRooms(storage, now + 3)[0].name, '갱신');
});

test('guest storage rejects malformed, unsafe slugs, future/expired entries, caps last 20 and tolerates unavailable or cleared storage', async () => {
  const { rememberRoom, readRecentRooms, RECENT_ROOMS_KEY } = await import('../src/lib/meetings/recent.ts');
  let value = '{broken'; const storage = { getItem: () => value, setItem: (_k, v) => { value = v; }, removeItem: () => { value = null; } };
  const now = 1800000000000;
  assert.deepEqual(readRecentRooms(storage, now), []);
  value = JSON.stringify([null, {}, { slug: '//evil.com', name: 'bad', visitedAt: now }, { slug: 'aB234xyz', name: {}, visitedAt: now }, { slug: 'aB234xyz', name: 'future', visitedAt: now + 1 }, { slug: 'aB234xyz', name: 'expired', visitedAt: now - 31 * 86400000 }]);
  assert.deepEqual(readRecentRooms(storage, now), []);
  assert.equal(rememberRoom({ slug: '../x', name: 'bad' }, storage, now), false);
  for (let i = 0; i < 25; i++) rememberRoom({ slug: 'room' + String(i).padStart(4, '0'), name: null }, storage, now + i);
  const rooms = readRecentRooms(storage, now + 30); assert.equal(rooms.length, 20); assert.equal(rooms[0].slug, 'room0024');
  assert.equal(readRecentRooms(storage, now + 31 * 86400000).length, 0);
  assert.equal(value, '[]');
  storage.removeItem(RECENT_ROOMS_KEY); assert.deepEqual(readRecentRooms(storage, now), []);
  const blocked = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.deepEqual(readRecentRooms(blocked, now), []); assert.equal(rememberRoom({ slug: 'aB234xyz', name: null }, blocked, now), false);
});
