import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPool } from '@vercel/postgres';
if (process.env.ALLOW_ACCOUNT_SCHEMA !== '1') throw Error('Explicit additive schema opt-in required');
const pool = createPool({ connectionString: process.env.POSTGRES_URL });
const client = await pool.connect();
try {
  const existing = ['rooms', 'participants', 'api_quota_windows', 'calculation_cache'];
  const before = await Promise.all(existing.map(table => client.query(`SELECT * FROM ${table} ORDER BY 1`)));
  const priorTables = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name");
  console.log(JSON.stringify({ priorTables: priorTables.rows.map(r => r.table_name) }));
  await client.query('BEGIN');
  await client.query(await readFile(new URL('./accounts.sql', import.meta.url), 'utf8'));
  const names = ['app_users', 'provider_accounts', 'auth_sessions', 'saved_locations'];
  const columns = await client.query("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position", [names]);
  const constraints = await client.query("SELECT table_name,constraint_type FROM information_schema.table_constraints WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,constraint_type", [names]);
  assert.equal(columns.rows.length, 28);
  assert.equal(constraints.rows.filter(r => r.constraint_type === 'PRIMARY KEY').length, 4);
  assert.equal(constraints.rows.filter(r => r.constraint_type === 'FOREIGN KEY').length, 3);
  for (const [i, table] of existing.entries()) assert.deepEqual((await client.query(`SELECT * FROM ${table} ORDER BY 1`)).rows, before[i].rows);
  await client.query('COMMIT');
  console.log(JSON.stringify({ columns: columns.rows, keys: constraints.rows.filter(r => r.constraint_type.includes('KEY')), preserved: Object.fromEntries(existing.map((name, i) => [name, before[i].rowCount])) }));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(JSON.stringify({ failed: true, kind: error?.code ?? error?.name })); process.exitCode = 1;
} finally { client.release(); await pool.end(); }
