import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPool } from '@vercel/postgres';
if (process.env.ALLOW_PARTICIPANT_IDENTITY_SCHEMA !== '1') throw Error('Explicit additive schema opt-in required');
const pool = createPool({ connectionString: process.env.POSTGRES_URL });
const client = await pool.connect();
const tables = ['rooms','participants','app_users','provider_accounts','auth_sessions','saved_locations','room_memberships','api_quota_windows','calculation_cache','saved_calculation_results'];
try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  const snapshot = async table => (await client.query(table === 'participants' ? "SELECT to_jsonb(p) - 'participant_user_id' AS original FROM participants p ORDER BY id" : `SELECT * FROM ${table} ORDER BY 1,2`)).rows;
  const before = await Promise.all(tables.map(snapshot));
  const sql = await readFile(new URL('./participant-identity.sql',import.meta.url),'utf8');
  await client.query(sql); await client.query(sql);
  for (const [i,table] of tables.entries()) assert.deepEqual(await snapshot(table),before[i]);
  const column = await client.query("SELECT is_nullable,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='participants' AND column_name='participant_user_id'");
  assert.deepEqual(column.rows,[{is_nullable:'YES',data_type:'text'}]);
  const fk = await client.query("SELECT confdeltype FROM pg_constraint WHERE conrelid='participants'::regclass AND contype='f' AND pg_get_constraintdef(oid) LIKE '%participant_user_id%'");
  assert.equal(fk.rows[0].confdeltype,'n');
  await client.query('COMMIT');
  const readback = await client.query("SELECT count(*)::int AS total,count(participant_user_id)::int AS associated FROM participants");
  console.log(JSON.stringify({additive:true,idempotent:true,readback:readback.rows[0],originalRowsPreserved:Object.fromEntries(tables.map((t,i)=>[t,before[i].length])),providerRequests:0}));
} catch(error) {
  await client.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({failed:true,kind:error?.code??error?.name}));process.exitCode=1;
} finally {client.release();await pool.end();}
