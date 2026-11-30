import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPool } from '@vercel/postgres';
if (process.env.ALLOW_MEETING_SCHEMA !== '1') throw Error('Explicit additive schema opt-in required');
const pool = createPool({ connectionString: process.env.POSTGRES_URL });
const client = await pool.connect();
const existing = ['rooms', 'participants', 'api_quota_windows', 'calculation_cache', 'app_users', 'provider_accounts', 'auth_sessions', 'saved_locations'];
try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  const before = await Promise.all(existing.map(table => client.query(`SELECT * FROM ${table} ORDER BY 1,2`)));
  await client.query(await readFile(new URL('./meetings.sql', import.meta.url), 'utf8'));
  const columns = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='room_memberships' ORDER BY ordinal_position");
  assert.deepEqual(columns.rows.map(row => row.column_name), ['user_id', 'room_id', 'created_at']);
  const constraints = await client.query("SELECT constraint_type FROM information_schema.table_constraints WHERE table_schema='public' AND table_name='room_memberships'");
  assert.equal(constraints.rows.filter(r => r.constraint_type === 'PRIMARY KEY').length, 1);
  assert.equal(constraints.rows.filter(r => r.constraint_type === 'FOREIGN KEY').length, 2);
  for (const [i, table] of existing.entries()) assert.deepEqual((await client.query(`SELECT * FROM ${table} ORDER BY 1,2`)).rows, before[i].rows);
  await client.query('COMMIT');
  const readback = await client.query("SELECT count(*)::integer AS count FROM room_memberships");
  console.log(JSON.stringify({ additiveTable: 'room_memberships', columns: 3, primaryKeys: 1, foreignKeys: 2, readbackMemberships: readback.rows[0].count, preserved: Object.fromEntries(existing.map((table, i) => [table, before[i].rowCount])) }));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {}); console.error(JSON.stringify({ failed: true, kind: error?.code ?? error?.name })); process.exitCode = 1;
} finally { client.release(); await pool.end(); }
