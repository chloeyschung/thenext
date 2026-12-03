import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {legacyDatabase} from './plans-fixture.mjs';

test('migration installer dry run rolls back, apply requires private backup and verifies schema/readback idempotently',async()=>{
 const {upgradePlans}=await import('../scripts/plan-migration.mjs');const db=await legacyDatabase();
 await db.query("UPDATE calculation_cache SET fingerprint='B'"); // retained legacy snapshot not yet in durable table
 const dir=await mkdtemp(join(process.env.TMPDIR??tmpdir(),'plans-install-'));
 const client={query:async(s,v)=>v?db.query(s,v):(await db.exec(s)).at(-1)};
 try{
  const dry=await upgradePlans(client);assert.equal(dry.committed,false);
  assert.equal((await db.query("SELECT to_regclass('plans') AS table")).rows[0].table,null);
  await assert.rejects(upgradePlans(client,{commit:true}),/backup/i);
  const file=join(dir,'before.json');const result=await upgradePlans(client,{commit:true,backupFile:file});assert.equal(result.committed,true);assert.equal(result.legacyMappings,1);
  assert.equal((await stat(file)).mode&0o777,0o600);assert.equal(JSON.parse(await readFile(file,'utf8')).tables.participants.length,2);
  const again=await upgradePlans(client);assert.equal(again.legacyMappings,1);assert.equal((await db.query('SELECT count(*)::int AS n FROM plans')).rows[0].n,1);
  let afterCommit=false;
  const changedClient={query:async(s,v)=>{const result=await client.query(s,v);if(s==='COMMIT'){afterCommit=true;await db.query("UPDATE rooms SET name='concurrent content change'");}return result;}};
  await assert.rejects(upgradePlans(changedClient,{commit:true,backupFile:join(dir,'second.json')}),e=>e.code==='POST_COMMIT_VERIFICATION_FAILED');
  assert.ok(afterCommit);assert.equal((await db.query('SELECT count(*)::int AS n FROM plans')).rows[0].n,1,'post-commit verification must not pretend it rolled back committed tables');
 }finally{await db.close();await rm(dir,{recursive:true,force:true});}
});
