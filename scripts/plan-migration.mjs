import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,stat,lstat} from 'node:fs/promises';
import {dirname,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
const tables=['rooms','participants','room_memberships','saved_calculation_results','calculation_cache','api_quota_windows','app_users','provider_accounts','auth_sessions','saved_locations','plans','legacy_room_plans'];
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const withoutTransaction=text=>text.replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'');
async function snapshot(client){
 const result={};
 for(const table of tables){
  if(!(await client.query('SELECT to_regclass($1) AS name',[`public.${table}`])).rows[0].name)continue;
  // Identifiers come solely from the fixed allowlist above. Sorting full JSON
  // produces deterministic snapshots without depending on a table's PK shape.
  result[table]=(await client.query(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`)).rows.map(x=>x.row);
 }
 return result;
}
function preserve(before,after){
 for(const [table,rows]of Object.entries(before)){
  if(['plans','legacy_room_plans'].includes(table))continue;
  const normalized=after[table].map(row=>{
   const copy={...row};
   if(table==='participants')delete copy.plan_id;
   if(table==='saved_calculation_results'&&!rows.some(x=>'options'in x))delete copy.options;
   return copy;
  });
  const original=rows.map(row=>{const copy={...row};if(table==='participants')delete copy.plan_id;return copy;});
  if(table==='saved_calculation_results'){
   const oldKeys=new Set(rows.map(r=>JSON.stringify([r.room_key,r.fingerprint])));
   const retained=normalized.filter(r=>oldKeys.has(JSON.stringify([r.room_key,r.fingerprint])));
   assert.deepEqual(retained.map(JSON.stringify).sort(),original.map(JSON.stringify).sort(),`${table} originals changed`);
   for(const extra of normalized.filter(r=>!oldKeys.has(JSON.stringify([r.room_key,r.fingerprint])))){
    const legacy=before.calculation_cache.find(r=>r.room_key===extra.room_key&&r.fingerprint===extra.fingerprint);
    assert.ok(legacy?.cache_until,'unexpected new saved snapshot');
    assert.deepEqual(extra.payload,legacy.payload);
    assert.equal(new Date(extra.computed_at).getTime(),new Date(legacy.cache_until).getTime()-600000);
   }
  }else assert.deepEqual(normalized.map(JSON.stringify).sort(),original.map(JSON.stringify).sort(),`${table} originals changed`);
  if(table==='participants')for(const row of rows.filter(x=>x.plan_id))assert.equal(after[table].find(x=>x.id===row.id)?.plan_id,row.plan_id,'existing plan assignment changed');
 }
}
export async function upgradePlans(client,{commit=false,backupFile}={}){
 if(commit&&(!backupFile||!isAbsolute(backupFile)))throw Error('Absolute private backup path required');
 await client.query('BEGIN');
 let committed=false;
 try{
  await client.query("SET LOCAL lock_timeout='10s'");
  await client.query('LOCK TABLE rooms, participants, room_memberships, saved_calculation_results, calculation_cache, api_quota_windows IN SHARE ROW EXCLUSIVE MODE');
  const before=await snapshot(client);
  if(commit){
   await mkdir(dirname(backupFile),{recursive:true,mode:0o700});
   const directory=await lstat(dirname(backupFile));
   if(!directory.isDirectory()||directory.isSymbolicLink()||(directory.mode&0o077))throw Error('Backup directory must be private (0700)');
   await writeFile(backupFile,JSON.stringify({createdAt:new Date().toISOString(),tables:before}),{flag:'wx',mode:0o600});
   assert.equal((await stat(backupFile)).mode&0o777,0o600);
  }
  // Include the other worker's additive options metadata. Backfill only absent
  // legacy snapshots using recorded completion time; never replace originals.
  for(const file of ['saved-results.sql','plans.sql'])await client.query(withoutTransaction(await readFile(new URL(file,import.meta.url),'utf8')));
  const after=await snapshot(client);preserve(before,after);
  assert.equal((await client.query('SELECT count(*)::int AS n FROM rooms r LEFT JOIN legacy_room_plans l ON l.room_id=r.id WHERE l.plan_id IS NULL')).rows[0].n,0,'missing initial mapping');
  assert.equal((await client.query('SELECT count(*)::int AS n FROM legacy_room_plans l JOIN plans p ON p.id=l.plan_id WHERE p.room_id<>l.room_id OR l.legacy_result_key<>l.room_id::text')).rows[0].n,0,'invalid legacy mapping');
  assert.equal((await client.query('SELECT count(*)::int AS n FROM participants p LEFT JOIN plans x ON p.plan_id=x.id AND p.room_id=x.room_id WHERE x.id IS NULL')).rows[0].n,0,'unmapped participant');
  const constraints=(await client.query("SELECT conname FROM pg_constraint WHERE conrelid='participants'::regclass AND conname='participants_room_plan_fk'")).rows;
  assert.equal(constraints.length,1);
  const columns=(await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='plans'")).rows.map(x=>x.column_name);
  for(const name of ['room_id','scheduled_date','scheduled_time','timezone','creator_user_id','created_at','updated_at'])assert.ok(columns.includes(name));
  const count=(await client.query('SELECT count(*)::int AS n FROM legacy_room_plans')).rows[0].n;
  if(commit){
   await client.query('COMMIT');committed=true;
   const readback=await snapshot(client);preserve(before,readback);
   assert.deepEqual(readback.plans,after.plans);assert.deepEqual(readback.legacy_room_plans,after.legacy_room_plans);
  }else{
   await client.query('ROLLBACK');
   assert.equal(digest(await snapshot(client)),digest(before),'dry run rollback changed original state');
  }
  return {committed:commit,legacyMappings:count,originalRowsPreserved:true,quotaUnchanged:true,providersCalled:0};
 }catch(error){
  if(committed)throw Object.assign(new Error('Migration committed; post-commit readback differs. Inspect schema and private backup before any further action.'),{code:'POST_COMMIT_VERIFICATION_FAILED'});
  await client.query('ROLLBACK').catch(()=>{});throw error;
 }
}
