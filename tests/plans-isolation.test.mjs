import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers.mjs';
const planId='22222222-2222-4222-8222-222222222222',roomId='11111111-1111-4111-8111-111111111111';
const params=p=>({params:Promise.resolve({slug:'roomSlug',planId:p})});
test('plan results GET is exact read-only and POST computes only scoped attendees, old endpoints remain first-plan only',async()=>{
 const calls=[]; const attendees=[{id:'p1'},{id:'p2'}];
 const deps={'@/lib/db/queries':{getRoomBySlug:async()=>({id:roomId}),getRoomPlan:async(s,p)=>p===planId?{id:planId,roomId}:null,listParticipants:async(...x)=>{calls.push(['attendees',...x]);return attendees;}},'@/lib/protections/results':{storedResults:async(...x)=>{calls.push(['read',...x]);return{status:'missing',candidates:[]};},protectedResults:async(...x)=>{calls.push(['compute',...x]);return{status:'ready',candidates:[]};}}};
 const {GET,POST}=load('../src/app/api/rooms/[slug]/results/route.ts',deps);
 const req=new Request('https://app.test/api?kind=station&refresh=1');
 assert.equal((await GET(req,params(planId))).status,200); assert.deepEqual(calls[0],['attendees',roomId,planId]); assert.equal(calls[1][0],'read');assert.equal(calls[1][1],planId);
 calls.length=0;
 assert.equal((await GET(req,params('foreign-id'))).status,404);assert.equal(calls.length,0);
 const post=new Request('https://app.test/api',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({action:'calculate',kind:'station'})});
 assert.equal((await POST(post,params(planId))).status,200);assert.equal(calls[1][0],'compute');assert.equal(calls[1][1],planId);
 calls.length=0;
 await GET(req,{params:Promise.resolve({slug:'roomSlug'})}); assert.equal(calls[0][1],roomId); assert.equal(calls[1][1],roomId);
});

test('plan participation validates room-plan scope and never trusts user IDs, guest/manual remains unclaimed',async()=>{
 const calls=[]; const {POST}=load('../src/app/api/rooms/[slug]/participants/route.ts',{'@/auth':{auth:handler=>(r,c)=>{r.auth={user:{id:'real-user'}};return handler(r,c);}},'@/lib/db/queries':{getRoomBySlug:async()=>({id:roomId}),getRoomPlan:async(s,p)=>p===planId?{id:planId,roomId}:null,addParticipant:async(...x)=>{calls.push(x);return{id:'p'};}}});
 const req=()=>new Request('https://app.test/api',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({name:'수동',participationSource:'manual',participantUserId:'spoof',addressLabel:'출발',lat:37,lng:127,transportMode:'car'})});
 assert.equal((await POST(req(),params('foreign'))).status,404);assert.equal(calls.length,0);
 assert.equal((await POST(req(),params(planId))).status,201);assert.equal(calls[0][0].roomId,roomId);assert.equal(calls[0][0].planId,planId);assert.equal(calls[0][0].participantUserId,undefined);assert.equal(calls[0][1],'real-user');
});
