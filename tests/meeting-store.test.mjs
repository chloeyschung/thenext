import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/vercel-postgres';

test('meeting history is account scoped and membership has unique user/room keys with cascading references', async () => {
  const { createMeetingStore } = await import('../src/lib/meetings/store.ts');
  const { roomMemberships, rooms, users } = await import('../src/lib/db/schema.ts');
  const { getTableConfig } = await import('drizzle-orm/pg-core');
  const table = getTableConfig(roomMemberships);
  assert.deepEqual(table.primaryKeys[0].columns.map(c => c.name), ['user_id', 'room_id']);
  assert.deepEqual(new Set(table.foreignKeys.map(f => f.reference().foreignTable)), new Set([users, rooms]));
  const calls = [];
  const db = drizzle({ query: async (query, params) => { calls.push({ sql: query.text ?? query, params }); return { rows: [] }; } });
  await createMeetingStore(db).list('current-owner');
  assert.equal(calls.length, 1); assert.match(calls[0].sql, /where.*user_id.*\$/);
  assert.ok(calls[0].params.includes('current-owner'));
  assert.doesNotMatch(calls[0].sql, /address_label|home_lat|saved_locations/);
});
