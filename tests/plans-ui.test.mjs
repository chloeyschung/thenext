import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
const slug='roomSlug',planId='22222222-2222-4222-8222-222222222222';
test('persistent room overview lists independent dated/undated plans and verified room members, not old attendee coordinates',async()=>{
 const now=new Date(); const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
 const deps={'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404');}},'@/components/ShareLink':{ShareLink:'share'},'@/components/RoomInvite':{RoomInvite:'room-invite'},'@/lib/db/queries':{getRoomBySlug:async()=>({id:'room',name:'오래 가는 모임'})},'@/lib/plans/store':{planStore:{list:async()=>[{id:planId,name:'다음 약속',scheduledDate:today,scheduledTime:'18:30',updatedAt:new Date('2026-12-01T00:00:00Z'),participantCount:0},{id:'old',name:'지난 약속',scheduledDate:'2020-01-01',updatedAt:new Date('2020-01-01T00:00:00Z'),participantCount:2},{id:'undated',name:'첫 약속',scheduledDate:null,updatedAt:new Date('2026-11-01T00:00:00Z'),participantCount:1}],members:async()=>[{name:'회원',joinedAt:new Date()}]}}};
 const tree=await load('../src/app/room/[slug]/page.tsx',deps).default({params:Promise.resolve({slug})});
 assert.match(text(tree),/예정된 약속/);assert.match(text(tree),/지난 약속/);assert.match(text(tree),/일시 미정/);assert.match(text(tree),/새 약속 만들기/);
 const share=elements(tree).find(n=>n.type==='share');assert.equal(share.props.invitePath,`/room/${slug}/invite`);
 assert.ok(elements(tree).some(n=>n.props.href===`/room/${slug}/plans/${planId}`));
 assert.equal(elements(tree).some(n=>n.props.href?.endsWith('/add')),false,'room membership is not attendance');
 assert.doesNotMatch(text(tree),/출발지|귀가지|채팅/);
});
test('plan detail scopes links, empty attendance, share, explicit calculation and contextual room back link',async()=>{
 const calls=[]; const deps={'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404');}},'@/components/ShareLink':{ShareLink:'share'},'@/components/CalculateResults':{CalculateResults:'calculate'},'@/components/PlanEditor':{PlanEditor:'editor'},'@/auth':{auth:async()=>null},'@/lib/db/queries':{getRoomPlan:async()=>({id:planId,roomId:'room',name:'저녁 약속',scheduledDate:null,scheduledTime:null}),listParticipants:async(...x)=>{calls.push(x);return[{id:'a'},{id:'b'}];}},'@/lib/protections/results':{roomStoredResults:async(id)=>{assert.equal(id,planId);return{status:'missing',candidates:[]};}}};
 const tree=await load('../src/components/PlanDetail.tsx',deps).default({params:Promise.resolve({slug,planId})});
 assert.deepEqual(calls,[['room',planId]]);assert.match(text(tree),/일시 미정/);
 const links=elements(tree).filter(n=>n.props.href);assert.ok(links.some(n=>n.props.href===`/room/${slug}`));assert.equal(links.some(n=>n.props.href===`/room/${slug}/plans/${planId}/join`),false,"sharing and the input-mode switch already provide self entry");assert.ok(links.some(n=>n.props.href===`/room/${slug}/plans/${planId}/add`));
 const calculate=elements(tree).find(n=>n.type==='calculate'); assert.equal(calculate.props.planId,planId);assert.match(calculate.props.resultsHref,new RegExp('/plans/'+planId+'/results'));
 assert.equal(elements(tree).find(n=>n.type==='share').props.invitePath,`/room/${slug}/plans/${planId}/join`);
});
test('actual plan calculate POST uses plan endpoint and navigates to same plan only after success',async()=>{
 let url; const paths=[];const {CalculateResults}=load('../src/components/CalculateResults.tsx',{'next/navigation':{useRouter:()=>({push:x=>paths.push(x)})},react:{useState:v=>[v,()=>{}],useRef:()=>({current:false})}},{fetch:async(u)=>{url=u;return{ok:true,json:async()=>({status:'ready'})};}});
 const resultHref=`/room/${slug}/plans/${planId}/results?kind=station`;
 const tree=CalculateResults({slug,planId,hasSavedResult:false,options:{kind:'station'},resultsHref:resultHref});
 await elements(tree).find(n=>n.type==='button').props.onClick();assert.equal(url,`/api/rooms/${slug}/plans/${planId}/results`);assert.deepEqual(paths,[resultHref]);
});


test('account room list describes plan/member counts, not a false result-ready total across plans',()=>{
 const {MeetingList}=load('../src/components/MeetingList.tsx',{'next/link':{default:'a'},react:{useState:v=>[v,()=>{}],useId:()=> 'search'}});
 const tree=MeetingList({meetings:[{slug:'roomSlug',name:'모임',participantCount:2,planCount:2,memberCount:1,updatedAt:'2026-12-03T00:00:00Z'}]});
 assert.match(text(tree),/2개 약속/);assert.match(text(tree),/멤버 1명/);assert.doesNotMatch(text(tree),/결과 확인 가능|2명 입력/);
});
