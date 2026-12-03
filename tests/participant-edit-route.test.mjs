import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load} from './helpers.mjs';
const room={id:'11111111-1111-4111-8111-111111111111',roomId:'11111111-1111-4111-8111-111111111111',name:'모임'};
const pid='22222222-2222-4222-8222-222222222222';
const edit={name:'바뀐 이름',addressLabel:'새 출발',lat:37.45,lng:127.05,transportMode:'car',homeAddressLabel:'새 귀가',homeLat:37.55,homeLng:127.15,returnTransportMode:'transit'};
function harness(session,result={status:'ok'}){
 const calls=[];
 const store={edit:async(...x)=>{calls.push(['edit',...x]);return result;},remove:async(...x)=>{calls.push(['remove',...x]);return result;}};
 const route=load('../src/app/api/rooms/[slug]/plans/[planId]/participants/[participantId]/route.ts',{
  '@/auth':{auth:h=>(req,ctx)=>{req.auth=session;return h(req,ctx);}},
  '@/lib/db/queries':{getRoomPlan:async(s,p)=>s==='roomSlug'&&p===room.id?room:null},
  '@/lib/participants/store':{participantEditStore:store},
 },{Buffer});
 return {route,calls};
}
const ctx=(planId=room.id,participantId=pid,slug='roomSlug')=>({params:Promise.resolve({slug,planId,participantId})});
const req=(method,body,{origin='https://app.test',type='application/json',headers={}}={})=>new Request('https://app.test/api/x?userId=forged',{method,headers:{origin,'content-type':type,...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});

test('PATCH validates, forwards session identity only and maps store outcomes',async()=>{
 const {route,calls}=harness({user:{id:'real-user'}});
 const res=await route.PATCH(req('PATCH',edit,{headers:{'x-user-id':'forged'}}),ctx());
 assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['edit',room.id,room.id,pid,edit,'real-user']);
 for(const bad of [{...edit,name:''},{...edit,participantUserId:'real-user'},{...edit,participationSource:'self'},{...edit,lat:'37'},{...edit,name:'x'.repeat(40000)}])
  assert.equal((await route.PATCH(req('PATCH',bad),ctx())).status,400);
 assert.equal((await route.PATCH(req('PATCH','{broken'),ctx())).status,400);
 assert.equal(calls.length,1);
});
test('same-origin JSON guard and room/plan scoping run before any write',async()=>{
 const {route,calls}=harness(null);
 assert.equal((await route.PATCH(req('PATCH',edit,{origin:'https://evil.test'}),ctx())).status,403);
 assert.equal((await route.DELETE(req('DELETE',undefined,{origin:'https://evil.test'}),ctx())).status,403);
 assert.equal((await route.DELETE(req('DELETE',undefined,{origin:''}),ctx())).status,403);
 assert.equal((await route.PATCH(req('PATCH',edit,{type:'text/plain'}),ctx())).status,415);
 assert.equal((await route.PATCH(req('PATCH',edit),ctx('33333333-3333-4333-8333-333333333333'))).status,404);
 assert.equal((await route.DELETE(req('DELETE'),ctx(room.id,pid,'otherSlug'))).status,404);
 assert.equal(calls.length,0);
});
test('guest DELETE carries no identity; forbidden and not-found outcomes map to 403/404',async()=>{
 const guest=harness(null);
 assert.equal((await guest.route.DELETE(req('DELETE',{userId:'real-user'}),ctx())).status,200);
 assert.deepEqual(guest.calls[0],['remove',room.id,room.id,pid,undefined]);
 const forbidden=harness({user:{id:'other-user'}},{status:'forbidden'});
 assert.equal((await forbidden.route.DELETE(req('DELETE'),ctx())).status,403);
 assert.equal((await forbidden.route.PATCH(req('PATCH',edit),ctx())).status,403);
 const missing=harness({user:{id:'real-user'}},{status:'not_found'});
 assert.equal((await missing.route.DELETE(req('DELETE'),ctx())).status,404);
 const failing=load('../src/app/api/rooms/[slug]/plans/[planId]/participants/[participantId]/route.ts',{'@/auth':{auth:h=>h},'@/lib/db/queries':{getRoomPlan:async()=>room},'@/lib/participants/store':{participantEditStore:{remove:async()=>{throw Error('db down secret-detail');}}}},{Buffer});
 const res=await failing.DELETE(req('DELETE'),ctx());assert.equal(res.status,503);assert.doesNotMatch(await res.text(),/secret-detail/);
});
