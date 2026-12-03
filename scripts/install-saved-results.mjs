import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPool } from '@vercel/postgres';
if (process.env.ALLOW_SAVED_RESULTS_SCHEMA !== '1') throw Error('Explicit additive schema opt-in required');
const pool = createPool({ connectionString: process.env.POSTGRES_URL });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  // Briefly block operational writes while copying and comparing; never change them.
  await client.query('LOCK TABLE calculation_cache, api_quota_windows IN SHARE MODE');
  const before = (await client.query('SELECT * FROM calculation_cache ORDER BY room_key')).rows;
  const quota = (await client.query('SELECT * FROM api_quota_windows ORDER BY scope')).rows;
  const ddl = await readFile(new URL('./saved-results.sql', import.meta.url), 'utf8');
  await client.query(ddl.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''));
  assert.deepEqual((await client.query('SELECT * FROM calculation_cache ORDER BY room_key')).rows, before);
  assert.deepEqual((await client.query('SELECT * FROM api_quota_windows ORDER BY scope')).rows, quota);
  const columns = (await client.query("SELECT column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='saved_calculation_results' ORDER BY ordinal_position")).rows;
  assert.deepEqual(columns, [
    { column_name:'room_key', data_type:'text', is_nullable:'NO' },
    { column_name:'fingerprint', data_type:'text', is_nullable:'NO' },
    { column_name:'payload', data_type:'jsonb', is_nullable:'NO' },
    { column_name:'computed_at', data_type:'timestamp with time zone', is_nullable:'NO' },
    { column_name:'options', data_type:'jsonb', is_nullable:'YES' },
  ]);
  const primaryKey = (await client.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='public.saved_calculation_results'::regclass AND contype='p'")).rows;
  assert.deepEqual(primaryKey, [{ definition:'PRIMARY KEY (room_key, fingerprint)' }]);
  const missing = await client.query(`SELECT count(*)::int AS n FROM calculation_cache c WHERE c.fingerprint IS NOT NULL AND c.payload IS NOT NULL AND c.cache_until IS NOT NULL AND jsonb_typeof(c.payload)='array' AND NOT EXISTS (SELECT 1 FROM saved_calculation_results s WHERE s.room_key=c.room_key AND s.fingerprint=c.fingerprint)`);
  assert.equal(missing.rows[0].n,0);
  await client.query('COMMIT');
  const readback = (await client.query('SELECT count(*)::int AS n FROM saved_calculation_results')).rows[0].n;
  assert.deepEqual((await client.query('SELECT * FROM api_quota_windows ORDER BY scope')).rows,quota);
  console.log(JSON.stringify({ additiveMigration:true, storedResults:readback, legacyRowsPreserved:before.length, quotaUnchanged:true, columns, primaryKey:primaryKey[0].definition, providersCalled:0 }));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(JSON.stringify({ failed:true, kind:error?.code ?? error?.name }));
  process.exitCode=1;
} finally { client.release(); await pool.end(); }
