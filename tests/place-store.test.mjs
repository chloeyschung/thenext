import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/vercel-postgres';

test('every saved-place read/update/delete SQL is parameterized and constrained by server owner', async () => {
  const { createSavedPlaceStore } = await import('../src/lib/saved-places/store.ts');
  const calls = [];
  const db = drizzle({ query: async (query, params) => { calls.push({ text: query.text ?? query, params }); return { rows: [] }; } });
  const store = createSavedPlaceStore(db);
  await store.list('owner');
  await store.update('owner', '878d17cc-16d1-44f5-91a4-68551005ff12', { kind: 'custom', label: '검증', addressLabel: '합성', detail: '', lat: 37.5, lng: 127 });
  await store.remove('owner', '878d17cc-16d1-44f5-91a4-68551005ff12');
  assert.equal(calls.length, 3);
  for (const call of calls) { assert.match(call.text, /where.*user_id.*\$/); assert.ok(call.params.includes('owner')); assert.ok(!call.text.includes("'owner'")); }
});
