import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {drizzle} from 'drizzle-orm/pglite';
import {legacyDatabase,migrate} from './plans-fixture.mjs';
// Synthetic fixture: room 1111 has manual row 2222 and account-linked row 3333 (real-user).
const room='11111111-1111-4111-8111-111111111111',manual='22222222-2222-4222-8222-222222222222',member='33333333-3333-4333-8333-333333333333';
const edit={name:'바뀐 이름',addressLabel:'새 출발',lat:37.45,lng:127.05,transportMode:'car',homeAddressLabel:'새 귀가',homeLat:37.55,homeLng:127.15,returnTransportMode:'transit'};
async function setup(){
 const client=await legacyDatabase();await migrate(client);
 await client.exec(await readFile(new URL('../scripts/participant-batches.sql',import.meta.url),'utf8'));
 await client.exec(`INSERT INTO app_users VALUES('other-user','다른 계정')`);
 const {createParticipantEditStore,createParticipantBatchStore}=await import('../src/lib/participants/store.ts');
 const database=drizzle(client);
 return {client,store:createParticipantEditStore(database),batches:createParticipantBatchStore(database)};
}
const rows=async(client,table)=>(await client.query(`SELECT to_jsonb(t)::text AS r FROM ${table} t ORDER BY 1`)).rows.map(x=>x.r);
const row=async(client,id)=>(await client.query('SELECT * FROM participants WHERE id=$1',[id])).rows[0];
const stamp=async client=>(await client.query('SELECT updated_at FROM plans WHERE id=$1',[room])).rows[0].updated_at;

test('authorization matrix: manual rows editable by any link holder, linked rows only by the same account',async()=>{
 const {client,store}=await setup();
 try{
  // manual row: guest (no session) and any signed-in account may edit
  assert.equal((await store.edit(room,room,manual,edit)).status,'ok');
  assert.equal((await row(client,manual)).name,'바뀐 이름');
  assert.equal((await store.edit(room,room,manual,{...edit,name:'다시'},'other-user')).status,'ok');
  assert.equal((await row(client,manual)).participant_user_id,null,'editing never links a manual row to the editor');
  // linked row: other account and guest are forbidden, nothing changes
  const before=await row(client,member);
  assert.equal((await store.edit(room,room,member,edit,'other-user')).status,'forbidden');
  assert.equal((await store.edit(room,room,member,edit)).status,'forbidden');
  assert.equal((await store.remove(room,room,member,'other-user')).status,'forbidden');
  assert.equal((await store.remove(room,room,member)).status,'forbidden');
  assert.deepEqual(await row(client,member),before);
  // the owning account may edit (linkage preserved) and delete
  assert.equal((await store.edit(room,room,member,edit,'real-user')).status,'ok');
  const owned=await row(client,member);assert.equal(owned.participant_user_id,'real-user');assert.equal(owned.home_address_label,'새 귀가');assert.equal(owned.return_transport_mode,'transit');assert.equal(owned.transport_mode,'car');
  assert.equal((await store.remove(room,room,member,'real-user')).status,'ok');
  assert.equal(await row(client,member),undefined);
  // guest deletes manual row
  assert.equal((await store.remove(room,room,manual)).status,'ok');
  assert.equal((await client.query('SELECT count(*)::int AS n FROM participants')).rows[0].n,0);
 }finally{await client.close();}
});

test('cross-plan, cross-room and malformed participant IDs are not found and change nothing',async()=>{
 const {client,store}=await setup();
 try{
  const {createPlanStore}=await import('../src/lib/plans/store.ts');
  const plans=createPlanStore(drizzle(client));
  const other=await plans.create(room,{name:'다른 약속',scheduledDate:null,scheduledTime:null});
  await client.exec(`INSERT INTO rooms(id,slug,name) VALUES('44444444-4444-4444-8444-444444444444','otherRm1','다른 모임')`);
  const snapshot=await rows(client,'participants');
  for(const [r,p,id] of [[room,other.id,manual],['44444444-4444-4444-8444-444444444444',room,manual],[room,room,'55555555-5555-4555-8555-555555555555'],[room,room,'not-a-uuid'],[room,'not-a-uuid',manual]]){
   assert.equal((await store.edit(r,p,id,edit,'real-user')).status,'not_found');
   assert.equal((await store.remove(r,p,id,'real-user')).status,'not_found');
  }
  // A linked row in a foreign scope is 404, not 403: no existence leak.
  assert.equal((await store.remove(room,other.id,member,'other-user')).status,'not_found');
  assert.deepEqual(await rows(client,'participants'),snapshot);
 }finally{await client.close();}
});

test('edit validates fields and never accepts account linkage fields',async()=>{
 const {client,store}=await setup();
 try{
  const snapshot=await rows(client,'participants');
  for(const bad of [{...edit,name:''},{...edit,lat:10},{...edit,transportMode:'walk'},{...edit,participantUserId:'real-user'},{...edit,participationSource:'self'},{...edit,isMember:true},Object.fromEntries(Object.entries(edit).filter(([k])=>k!=='homeLat'))])
   await assert.rejects(store.edit(room,room,manual,bad,'real-user'));
  assert.deepEqual(await rows(client,'participants'),snapshot);
 }finally{await client.close();}
});

test('edit and delete advance plan and room last-updated time; failed attempts do not',async()=>{
 const {client,store}=await setup();
 try{
  const {createPlanStore}=await import('../src/lib/plans/store.ts');const {createMeetingStore}=await import('../src/lib/meetings/store.ts');
  const plans=createPlanStore(drizzle(client)),meetings=createMeetingStore(drizzle(client));
  await client.query("UPDATE plans SET updated_at='2026-05-01T00:00:00Z' WHERE id=$1",[room]);
  const old=await stamp(client);
  await store.edit(room,room,member,edit,'other-user');
  assert.deepEqual(await stamp(client),old,'forbidden attempt is not a mutation');
  await store.edit(room,room,manual,edit);
  const edited=await stamp(client);assert.ok(edited>old);
  assert.equal((await plans.list(room))[0].updatedAt.getTime(),edited.getTime());
  await client.query("UPDATE plans SET updated_at='2026-05-01T00:00:00Z' WHERE id=$1",[room]);
  await store.remove(room,room,manual);
  const removed=await stamp(client);assert.ok(removed>old);
  assert.equal((await meetings.list('real-user'))[0].updatedAt.getTime(),removed.getTime());
 }finally{await client.close();}
});

test('deleting batch rows: replay returns the stored original response and never re-inserts',async()=>{
 const {client,store,batches}=await setup();
 try{
  const person={participationSource:'manual',name:'일괄',addressLabel:'출발',lat:37.5,lng:127,transportMode:'transit'};
  const input={requestId:crypto.randomUUID(),participants:[person,{...person,name:'일괄2'}]};
  const first=await batches.add(room,room,input);
  for(const id of first.ids)assert.equal((await store.remove(room,room,id)).status,'ok');
  const count=async()=>(await client.query('SELECT count(*)::int AS n FROM participants')).rows[0].n;
  const after=await count();
  const replay=await batches.add(room,room,input);
  // Same receipt IDs; the public summary reflects only rows that still exist.
  assert.deepEqual(replay.ids,first.ids);assert.deepEqual(replay.participants,[]);
  assert.equal(await count(),after);
  for(const id of first.ids)assert.equal(await row(client,id),undefined);
 }finally{await client.close();}
});

test('edit and delete leave saved results, cache and quota untouched',async()=>{
 const {client,store}=await setup();
 try{
  const before=await Promise.all(['saved_calculation_results','calculation_cache','api_quota_windows'].map(t=>rows(client,t)));
  await store.edit(room,room,manual,edit);await store.remove(room,room,member,'real-user');
  assert.deepEqual(await Promise.all(['saved_calculation_results','calculation_cache','api_quota_windows'].map(t=>rows(client,t))),before);
 }finally{await client.close();}
});

test('after edit the old saved result stays stored but no longer matches, so the plan offers a fresh find without computing',async()=>{
 const {client,store}=await setup();
 try{
  await client.exec(await readFile(new URL('../scripts/saved-results.sql',import.meta.url),'utf8'));
  const {load}=await import('./helpers.mjs');const {storedResults,protectedResults}=await import('../src/lib/protections/results.ts');
  const sql=async(parts,...values)=>{const q=parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,'');const r=await client.query(q,values);return{rows:r.rows,rowCount:r.rows.length};};
  const {protectionStore}=load('../src/lib/protections/store.ts',{'server-only':{},'@vercel/postgres':{sql}},{process});
  const {createPlanStore}=await import('../src/lib/plans/store.ts');const plans=createPlanStore(drizzle(client));
  const people=async()=>(await plans.attendees(room,room)).map(r=>({...r,isMember:Boolean(r.participantUserId)}));
  await protectedResults(room,await people(),{store:protectionStore,compute:async()=>[]});
  assert.equal((await storedResults(room,await people(),{store:protectionStore})).status,'cached');
  const saved=await rows(client,'saved_calculation_results');const quota=await rows(client,'api_quota_windows');
  await store.edit(room,room,manual,edit);
  let computes=0;
  assert.equal((await storedResults(room,await people(),{store:protectionStore,compute:async()=>{computes++;return[];}})).status,'missing');
  assert.equal(computes,0);
  assert.deepEqual(await rows(client,'saved_calculation_results'),saved);assert.deepEqual(await rows(client,'api_quota_windows'),quota);
 }finally{await client.close();}
});
