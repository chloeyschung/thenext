import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {drizzle} from 'drizzle-orm/pglite';
import {legacyDatabase,migrate} from './plans-fixture.mjs';
import {createPlanStore} from '../src/lib/plans/store.ts';
import {protectedResults,storedResults,roomStoredResults,calculationFingerprint} from '../src/lib/protections/results.ts';
import {load} from './helpers.mjs';

test('real SQL results and leases are per-plan, durable A-B-A reads are free and all plans share unchanged rolling quota',async()=>{
 const pg=await legacyDatabase();await pg.exec(await readFile(new URL('../scripts/saved-results.sql',import.meta.url),'utf8'));await migrate(pg);
 const plans=createPlanStore(drizzle(pg)),room='11111111-1111-4111-8111-111111111111';
 const sql=async(parts,...values)=>{const query=parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,'');const r=await pg.query(query,values);return{rows:r.rows,rowCount:r.rows.length};};
 const{protectionStore:store}=load('../src/lib/protections/store.ts',{'server-only':{},'@vercel/postgres':{sql}},{process});
 const people=[{id:'same-input-a',name:'A',addressLabel:'출발',lat:37,lng:127,transportMode:'car'},{id:'same-input-b',name:'B',addressLabel:'다른 출발',lat:37.5,lng:127.5,transportMode:'transit',homeLat:37.4,homeLng:127.4,returnTransportMode:'car'}];
 try{
  const a=await plans.create(room,{name:'A',scheduledDate:null,scheduledTime:null}),b=await plans.create(room,{name:'B',scheduledDate:null,scheduledTime:null});
  const old=await pg.query('SELECT * FROM saved_calculation_results WHERE room_key=$1',[room]);const quota=await pg.query('SELECT * FROM api_quota_windows');
  let computes=0;const compute=async()=>{computes++;return[];};
  const first=await protectedResults(a.id,people,{store,kind:'station',compute});assert.equal(first.status,'ready');
  assert.equal((await storedResults(b.id,people,{store,kind:'station'})).status,'missing');assert.equal(computes,1);
  await pg.query("UPDATE saved_calculation_results SET computed_at='2026-01-01T00:00:00Z' WHERE room_key=$1",[a.id]);
  const savedA=(await storedResults(a.id,people,{store,kind:'station'})).computedAt;
  await protectedResults(a.id,people,{store,kind:'restaurant',food:'한식',compute});
  assert.equal((await storedResults(a.id,people,{store,kind:'station'})).computedAt,savedA);assert.equal(computes,2);
  assert.equal((await roomStoredResults(a.id,people,{store})).options.food,'한식');
  assert.ok(await store.acquire(a.id,'held','owner-A'));assert.equal(await store.acquire(a.id,'other','owner-A2'),false);
  assert.ok(await store.acquire(b.id,'held','owner-B'));await store.release(b.id,'owner-A');assert.ok(await store.isOwner(b.id,'owner-B'));
  await store.release(a.id,'owner-A');await store.release(b.id,'owner-B');
  await protectedResults(a.id,people,{store,kind:'station',recalculate:true,compute:async()=>{throw Error('offline');}});
  assert.equal((await storedResults(a.id,people,{store,kind:'station'})).computedAt,savedA);
  assert.deepEqual((await pg.query('SELECT * FROM saved_calculation_results WHERE room_key=$1',[room])).rows,old.rows);
  assert.deepEqual((await pg.query('SELECT * FROM api_quota_windows')).rows,quota.rows);
  const fp=calculationFingerprint(people,'tmap',{kind:'station'});assert.equal((await store.read(a.id,fp)).computedAt,savedA);
  await pg.query("UPDATE api_quota_windows SET reservations=ARRAY[]::timestamptz[] WHERE scope='tmap:summary'");
  const admitted=await Promise.all(Array.from({length:12},()=>store.reserve()));assert.equal(admitted.filter(Boolean).length,8);
  assert.equal((await plans.list(room)).find(p=>p.id===a.id).updatedAt.toISOString(),(await roomStoredResults(a.id,people,{store})).computedAt);
 }finally{await pg.close();}
});
