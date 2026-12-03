import assert from 'node:assert/strict';
import {test} from 'node:test';
import {drizzle} from 'drizzle-orm/pglite';
import {readFile} from 'node:fs/promises';
import {legacyDatabase,migrate} from './plans-fixture.mjs';
const room='11111111-1111-4111-8111-111111111111';
const person={participationSource:'manual',name:'친구',addressLabel:'출발',lat:37.5,lng:127,transportMode:'transit',homeAddressLabel:'귀가',homeLat:37.6,homeLng:127.1,returnTransportMode:'car'};
test('manual batch atomically saves independent guests, replays original IDs and rejects changed context',async()=>{
 const client=await legacyDatabase();await migrate(client);
 try{
  await client.exec(await readFile(new URL('../scripts/participant-batches.sql',import.meta.url),'utf8'));
  const {createParticipantBatchStore}=await import('../src/lib/participants/store.ts');
  const store=createParticipantBatchStore(drizzle(client));
  const id=crypto.randomUUID(); const input={requestId:id,participants:[person,{...person,name:'두번째',lat:37.7}]};
  const first=await store.add(room,room,input,'real-user');
  assert.equal(first.ids.length,2);
  const before=await client.query('SELECT updated_at FROM plans WHERE id=$1',[room]);
  assert.deepEqual(await store.add(room,room,input,'real-user'),first);
  assert.deepEqual(await client.query('SELECT updated_at FROM plans WHERE id=$1',[room]),before);
  await assert.rejects(store.add(room,room,{...input,participants:[person]},'real-user'),/IDEMPOTENCY_CONFLICT/);
  await assert.rejects(store.add(room,room,input),/IDEMPOTENCY_CONFLICT/);
  assert.equal((await client.query('SELECT * FROM participants')).rows.length,4);
  assert.equal((await client.query('SELECT * FROM participants WHERE id = ANY($1::uuid[]) AND participant_user_id IS NOT NULL',[first.ids])).rows.length,0);
  assert.equal((await client.query('SELECT * FROM room_memberships')).rows.length,1);
  await assert.rejects(store.add(room,room,{requestId:crypto.randomUUID(),participants:[person,{...person,name:''}]}));
  assert.equal((await client.query('SELECT * FROM participants')).rows.length,4);
  await assert.rejects(store.add('99999999-9999-4999-8999-999999999999',room,{requestId:crypto.randomUUID(),participants:[person]}));
  assert.equal((await client.query('SELECT * FROM participant_batches')).rows.length,1);
  // A failure after participant insertion must roll back both receipt and rows.
  await assert.rejects(store.add(room,room,{requestId:crypto.randomUUID(),participants:[person]},'missing-user'));
  assert.equal((await client.query('SELECT * FROM participants')).rows.length,4);
  assert.equal((await client.query('SELECT * FROM participant_batches')).rows.length,1);
  const fresh = {requestId:crypto.randomUUID(),participants:Array.from({length:10},(_,i)=>({...person,name:`추가 ${i}`}))};
  const simultaneous = await Promise.all([store.add(room,room,fresh),store.add(room,room,fresh)]);
  assert.deepEqual(simultaneous[0],simultaneous[1]);assert.equal(simultaneous[0].ids.length,10);
  assert.equal((await client.query('SELECT * FROM participants')).rows.length,14);
  await assert.rejects(store.add(room,room,{requestId:crypto.randomUUID(),participants:Array(11).fill(person)}));
  await assert.rejects(store.add(room,room,{requestId:crypto.randomUUID(),participants:[]}));
 }finally{await client.close();}
});
