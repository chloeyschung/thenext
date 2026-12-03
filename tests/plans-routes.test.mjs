import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load} from './helpers.mjs';
const slug='roomSlug', room={id:'11111111-1111-4111-8111-111111111111',slug,name:'모임'}, plan={id:'22222222-2222-4222-8222-222222222222',roomId:room.id,name:'약속'};
const context=(planId=plan.id)=>({params:Promise.resolve({slug,planId})});
function request(path,body,method='POST',origin='https://app.test') {return new Request('https://app.test'+path,{method,headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});}
function harness(file){
 const calls=[];
 const store={list:async id=>{calls.push(['list',id]);return [plan];},create:async(...x)=>{calls.push(['create',...x]);return plan;},get:async(r,p)=>p===plan.id?plan:null,edit:async(...x)=>{calls.push(['edit',...x]);return x[3]==='owner'?plan:null;},initial:async()=>plan,acceptRoomInvite:async(...x)=>calls.push(['invite',...x]),join:async(...x)=>{calls.push(['join',...x]);return {id:'attendee'};},resultKey:async()=>plan.id};
 const deps={'@/auth':{auth:handler=>(req,ctx)=>{req.auth={user:{id:'owner'}};return handler(req,ctx);}},'@/lib/db/queries':{getRoomBySlug:async s=>s===slug?room:null},'@/lib/plans/store':{planStore:store},'@/lib/plans/input':load('../src/lib/plans/input.ts'),'@/lib/saved-places/http':load('../src/lib/saved-places/http.ts')};
 return {route:load(file,deps),calls};
}
test('plan create/list are room scoped same-origin bounded validated and use session creator only',async()=>{
 const {route,calls}=harness('../src/app/api/rooms/[slug]/plans/route.ts');
 assert.equal((await route.POST(request('/x',{name:'다음 약속'}),context())).status,201);
 assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['create',room.id,{name:'다음 약속',scheduledDate:null,scheduledTime:null},'owner']);
 for(const body of [{creatorUserId:'spoof'},{scheduledTime:'18:30'},{name:'x'.repeat(9000)}])assert.equal((await route.POST(request('/x',body),context())).status,400);
 assert.equal((await route.POST(request('/x',{},'POST','https://evil.test'),context())).status,403);
 assert.equal(calls.length,1);
 const response=await route.GET(new Request('https://app.test/x'),context()); assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);assert.equal((await response.json()).plans.length,1);
});
test('editing plans hides cross-room IDs and enforces server creator, never body identity',async()=>{
 const {route,calls}=harness('../src/app/api/rooms/[slug]/plans/[planId]/route.ts');
 assert.equal((await route.PATCH(request('/x',{name:'수정'},'PATCH'),context())).status,200);
 assert.equal(calls[0][4],'owner');
 assert.equal((await route.PATCH(request('/x',{name:'수정'},'PATCH'),context('foreign-plan'))).status,404);
 assert.equal((await route.PATCH(request('/x',{creatorUserId:'owner'},'PATCH'),context())).status,400);
});
test('room invite adds only persisted membership and never attendance or plans',async()=>{
 const {route,calls}=harness('../src/app/api/rooms/[slug]/membership/route.ts');
 assert.equal((await route.POST(request('/x',{}),context())).status,200);
 assert.deepEqual(calls,[['invite',room.id,'owner']]);
});
