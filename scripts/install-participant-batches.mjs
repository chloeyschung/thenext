// Additive release operator only. Never run by pages, builds or tests implicitly.
import assert from 'node:assert/strict';
import {createPool} from '@vercel/postgres';
import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import {dirname,isAbsolute} from 'node:path';
const tables=['rooms','participants','room_memberships','saved_calculation_results','calculation_cache','api_quota_windows','app_users','provider_accounts','auth_sessions','saved_locations','plans','legacy_room_plans'];
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>!['--apply','--check'].includes(x)))throw Error('Use --check or --apply');
if(apply && (process.env.ALLOW_BATCH_SCHEMA!=='1'||!isAbsolute(process.env.BATCH_SCHEMA_BACKUP??'')))throw Error('Explicit opt-in and absolute private backup required');
const pool=createPool({connectionString:process.env.POSTGRES_URL});
let client,committed=false;
async function snapshot(){const result={};for(const t of tables)result[t]=(await client.query(`SELECT to_jsonb(t) AS row FROM ${t} t ORDER BY to_jsonb(t)::text`)).rows.map(x=>x.row);return result;}
try{
 client=await pool.connect();await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='10s'");
 await client.query(`LOCK TABLE ${tables.join(',')} IN SHARE ROW EXCLUSIVE MODE`);
 const before=await snapshot();
 if(apply){
  const path=process.env.BATCH_SCHEMA_BACKUP;await mkdir(dirname(path),{recursive:true,mode:0o700});
  const directory=await lstat(dirname(path));assert.ok(directory.isDirectory()&&!directory.isSymbolicLink()&&!(directory.mode&0o077));
  await writeFile(path,JSON.stringify({createdAt:new Date().toISOString(),tables:before}),{flag:'wx',mode:0o600});
 }
 await client.query(await readFile(new URL('./participant-batches.sql',import.meta.url),'utf8'));
 assert.deepEqual(await snapshot(),before,'Original data changed');
 const constraints=(await client.query("SELECT contype FROM pg_constraint WHERE conrelid='participant_batches'::regclass ORDER BY contype")).rows.map(x=>x.contype);
 assert.ok(constraints.includes('p')&&constraints.includes('f'));
 await client.query(apply?'COMMIT':'ROLLBACK');committed=apply;
 assert.deepEqual(await snapshot(),before,'Readback differs');
 if(apply)assert.equal((await client.query("SELECT to_regclass('public.participant_batches') AS name")).rows[0].name,'participant_batches');
 console.log(JSON.stringify({committed,originalRowsPreserved:true,quotaUnchanged:true,resultsUnchanged:true,providersCalled:0,counts:Object.fromEntries(Object.entries(before).map(([k,v])=>[k,v.length]))}));
}catch(e){if(!committed)await client?.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({failed:true,committed,kind:e.code??e.name,detailsOmitted:true}));process.exitCode=1;}finally{client?.release();await pool.end();}
