import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load} from './helpers.mjs';
const person={participationSource:'manual',name:'친구',addressLabel:'출발',lat:37.5,lng:127,transportMode:'car'};
const room={id:'11111111-1111-4111-8111-111111111111',name:'모임'};
test('batch route validates limits, forgery, scope and same-origin JSON before one atomic write',async()=>{
 let writes=0, input;
 const {POST}=load('../src/app/api/rooms/[slug]/participants/route.ts',{
  '@/auth':{auth:h=>h},'@/lib/db/queries':{getRoomBySlug:async()=>room,getRoomPlan:async(s,p)=>p===room.id?{...room,roomId:room.id}:null},
  '@/lib/plans/store':{planStore:{initial:async()=>room}},
  '@/lib/participants/store':{participantBatchStore:{add:async(...args)=>{writes++;input=args;return {ids:['a','b']}}}},
 },{Buffer});
 const ctx=p=>({params:Promise.resolve({slug:'roomSlug',...(p?{planId:p}:{})})});
 const req=(body,origin='https://app.test',type='application/json')=>new Request('https://app.test/api',{method:'POST',headers:{origin,'content-type':type},body:JSON.stringify(body)});
 const body={requestId:crypto.randomUUID(),participants:[person,person]};
 let res=await POST(req(body),ctx());assert.equal(res.status,201);assert.deepEqual((await res.json()).ids,['a','b']);assert.equal(input[1],room.id);
 for(const invalid of [{...body,participants:[]},{...body,participants:Array(11).fill(person)},{...body,participants:[person,{...person,name:''}]},{...body,participants:[{...person,participationSource:'self'}]},{...body,requestId:'bad'},{...body,actor:'forged'},{...body,extra:'x'.repeat(33000)}]) assert.equal((await POST(req(invalid),ctx())).status,400);
 assert.equal((await POST(req(body,'https://evil.test'),ctx())).status,403);
 assert.equal((await POST(req(body,'https://app.test','text/plain'),ctx())).status,415);
 assert.equal((await POST(req(body),ctx('foreign'))).status,404);
 assert.equal(writes,1);
});
