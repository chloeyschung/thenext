import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/pglite';
import { legacyDatabase, migrate } from './plans-fixture.mjs';

const oldRoom='11111111-1111-4111-8111-111111111111';
test('plans belong to one room, start empty, never inherit private travel or infer membership by names', async()=>{
 const client=await legacyDatabase(); await migrate(client);
 try {
  const {createPlanStore}=await import('../src/lib/plans/store.ts');
  const store=createPlanStore(drizzle(client));
  const p=await store.create(oldRoom,{name:'다음 만남',scheduledDate:null,scheduledTime:null},'real-user');
  assert.notEqual(p.id,oldRoom); assert.equal(p.scheduledDate,null); assert.equal(p.scheduledTime,null);
  assert.equal((await store.attendees(oldRoom,p.id)).length,0);
  assert.equal((await store.attendees(oldRoom,oldRoom)).length,2);
  assert.equal((await client.query('SELECT * FROM room_memberships')).rows.length,1);
  assert.equal(await store.get('99999999-9999-4999-8999-999999999999',p.id),null);
  assert.equal(await store.get(oldRoom,'invalid-token'),null);
  const guests=await store.members(oldRoom); assert.deepEqual(guests.map(x=>x.name),['동명이인']);
  await store.join(oldRoom,p.id,{name:'manual',participationSource:'manual',addressLabel:'수동',lat:37.2,lng:127.3,transportMode:'car',homeAddressLabel:'귀가',homeLat:37.3,homeLng:127.4,returnTransportMode:'transit'},'real-user');
  let attendees=await store.attendees(oldRoom,p.id); assert.equal(attendees.length,1); assert.equal(attendees[0].participantUserId,null); assert.equal(attendees[0].returnTransportMode,'transit');
  await store.join(oldRoom,p.id,{name:'self',participationSource:'self',addressLabel:'본인',lat:37.1,lng:127,transportMode:'transit'},'real-user');
  attendees=await store.attendees(oldRoom,p.id); assert.equal(attendees[1].participantUserId,'real-user');
  await assert.rejects(store.join('99999999-9999-4999-8999-999999999999',p.id,{name:'bad',addressLabel:'bad',lat:37,lng:127,transportMode:'car'}));
  assert.equal((await store.attendees(oldRoom,oldRoom)).length,2);
  const list=await store.list(oldRoom); assert.equal(list.length,2); assert.equal(list[0].id,p.id); assert.equal(list[0].participantCount,2);
  assert.equal(await store.resultKey(oldRoom,oldRoom),oldRoom); assert.equal(await store.resultKey(oldRoom,p.id),p.id);
  const before=(await store.get(oldRoom,p.id)).updatedAt;
  await store.edit(oldRoom,p.id,{name:'바뀐 약속',scheduledDate:'2027-01-03',scheduledTime:'18:30'},'real-user');
  const edited=await store.get(oldRoom,p.id); assert.equal(edited.name,'바뀐 약속'); assert.equal(edited.scheduledDate,'2027-01-03'); assert.equal(edited.scheduledTime,'18:30:00'); assert.ok(edited.updatedAt>=before);
  assert.equal(await store.edit(oldRoom,p.id,{name:'spoof',scheduledDate:null,scheduledTime:null}),null,'authenticated creator required for owned plans');
  assert.equal((await store.get(oldRoom,p.id)).name,'바뀐 약속');
 }finally{await client.close();}
});

test('new room creates one empty initial plan atomically and authenticated membership stays room scoped',async()=>{
 const client=await legacyDatabase(); await migrate(client);
 try{
  const {createMeetingStore}=await import('../src/lib/meetings/store.ts');
  const {createPlanStore}=await import('../src/lib/plans/store.ts');
  const db=drizzle(client); const meetings=createMeetingStore(db); const plans=createPlanStore(db);
  const room=await meetings.create('새 모임','real-user');
  const initial=await plans.initial(room.id); assert.equal(initial.creatorUserId,'real-user'); assert.equal(initial.roomId,room.id); assert.equal(initial.scheduledDate,null); assert.equal((await plans.attendees(room.id,initial.id)).length,0);
  const p=await plans.create(room.id,{name:'두번째',scheduledDate:null,scheduledTime:null});
  await plans.acceptRoomInvite(room.id,'real-user');
  assert.equal((await client.query('SELECT * FROM room_memberships WHERE room_id=$1',[room.id])).rows.length,1);
  assert.equal((await plans.attendees(room.id,p.id)).length,0);
  const list=await meetings.list('real-user'); assert.equal(list[0].slug,room.slug); assert.equal(list[0].planCount,2); assert.equal(list[0].memberCount,1);
  assert.equal((await meetings.list('not-member')).length,0);
  await migrate(client); assert.equal((await plans.list(room.id)).length,2,'repeat migration creates no extra initial plan');
 }finally{await client.close();}
});


test('Drizzle retains room-plan composite participant FK and schedule constraints',async()=>{
 const {getTableConfig}=await import('drizzle-orm/pg-core');
 const {participants,plans}=await import('../src/lib/db/schema.ts');
 const p=getTableConfig(participants),plan=getTableConfig(plans);
 assert.ok(p.foreignKeys.some(f=>f.reference().columns.map(c=>c.name).join(',')==='room_id,plan_id'));
 assert.equal(plan.checks.length,2);
});
