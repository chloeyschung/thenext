import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from '../src/lib/db/schema.ts';

test('durable result schema keys each room and exact fingerprint independently with no expiry', () => {
  assert.ok(schema.savedCalculationResults, 'missing durable result table');
  const config = getTableConfig(schema.savedCalculationResults);
  assert.deepEqual(config.primaryKeys[0].columns.map(c => c.name), ['room_key', 'fingerprint']);
  assert.deepEqual(config.columns.map(c => c.name), ['room_key', 'fingerprint', 'payload', 'computed_at', 'options']);
  assert.ok(config.columns.filter(c => c.name !== 'options').every(c => c.notNull));
  assert.equal(config.columns.find(c => c.name === 'options').notNull, false, 'legacy options remain nullable');
});
