import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {drizzle} from 'drizzle-orm/pglite';
import {load,elements,text} from './helpers.mjs';
import {legacyDatabase,migrate} from './plans-fixture.mjs';

const room='11111111-1111-4111-8111-111111111111';
const person={participationSource:'manual',name:'친구',addressLabel:'합성 출발',lat:37.5,lng:127,transportMode:'transit',homeAddressLabel:'합성 귀가',homeLat:37.6,homeLng:127.1,returnTransportMode:'car'};

test('batch store returns a public summary of the created rows and the plan headcount, also on replay',async()=>{
 const client=await legacyDatabase();await migrate(client);
 try{
  await client.exec(await readFile(new URL('../scripts/participant-batches.sql',import.meta.url),'utf8'));
  const {createParticipantBatchStore}=await import('../src/lib/participants/store.ts');
  const store=createParticipantBatchStore(drizzle(client));
  const input={requestId:crypto.randomUUID(),participants:[person,{...person,name:'두번째',addressLabel:'합성 부산역',transportMode:'car',homeAddressLabel:'합성 부산역',homeLat:37.5,homeLng:127,returnTransportMode:'car'}]};
  const baseline=Number((await client.query('SELECT count(*)::int AS n FROM participants WHERE room_id=$1 AND plan_id=$1',[room])).rows[0].n);
  const first=await store.add(room,room,input,'real-user');
  assert.deepEqual(first.participants.map(p=>p.id),first.ids);
  assert.deepEqual(first.participants.map(p=>p.name),['친구','두번째']);
  assert.deepEqual(Object.keys(first.participants[0]).sort(),['addressLabel','homeAddressLabel','id','name','returnTransportMode','transportMode']);
  assert.equal(first.participants[0].homeAddressLabel,'합성 귀가');assert.equal(first.participants[0].returnTransportMode,'car');
  assert.equal(first.planParticipantCount,baseline+2,'existing attendees plus the two new rows');
  assert.equal(JSON.stringify(first).includes('real-user'),false);
  const replay=await store.add(room,room,input,'real-user');
  assert.deepEqual(replay,first);
 }finally{await client.close();}
});

test('batch route forwards the server summary and plan headcount',async()=>{
 const summary=[{id:'a',name:'서버',addressLabel:'출발',homeAddressLabel:'출발',transportMode:'car',returnTransportMode:'car'}];
 const {POST}=load('../src/app/api/rooms/[slug]/participants/route.ts',{
  '@/auth':{auth:h=>h},'@/lib/db/queries':{getRoomBySlug:async()=>({id:room,name:'모임'}),getRoomPlan:async()=>null},
  '@/lib/plans/store':{planStore:{initial:async()=>({id:room})}},
  '@/lib/participants/store':{participantBatchStore:{add:async()=>({ids:['a'],participants:summary,planParticipantCount:4})}},
 },{Buffer});
 const res=await POST(new Request('https://app.test/api',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),participants:[person]})}),{params:Promise.resolve({slug:'roomSlug'})});
 const body=await res.json();assert.equal(res.status,201);assert.deepEqual(body.participants,summary);assert.equal(body.planParticipantCount,4);
});

function manualHarness(response){
 const states=[];let cursor=0;
 const react={useEffect(){},useRef(v){const i=cursor++;if(!(i in states))states[i]={current:v};return states[i]},useState(v){const i=cursor++;if(!(i in states))states[i]=typeof v==='function'?v():v;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v]}};
 const fieldDeps={react,'@/components/AddressSearchInput':{AddressSearchInput:'address-search'},'@/components/TransportModeToggle':{TransportModeToggle:'mode-toggle'}};
 const {ManualParticipantForm}=load('../src/components/ManualParticipantForm.tsx',{react,'@/components/ParticipantFields':load('../src/components/ParticipantFields.tsx',fieldDeps),'next/link':{default:'a'},'@/components/ShareLink':{ShareLink:'share-link'},'@/lib/meetings/recent':{rememberRoom:()=>true}},{crypto,Error,fetch:async()=>Response.json(response,{status:201})});
 return ()=>{cursor=0;return ManualParticipantForm({slug:'roomSlug',planId:'plan-id'})};
}

test('success screen lists the people the server created with a short route summary, never account data',async()=>{
 const render=manualHarness({ids:['a','b'],count:2,planParticipantCount:5,participantUserId:'acct-secret',participants:[
  {id:'a',name:'서버 민서',addressLabel:'합성 서울역',homeAddressLabel:'합성 서울역',transportMode:'transit',returnTransportMode:'transit'},
  {id:'b',name:'서버 준호',addressLabel:'합성 판교역',homeAddressLabel:'합성 귀가지',transportMode:'car',returnTransportMode:'transit'}]});
 let tree;
 for(let i=0;i<2;i++){
  if(i)elements(render()).find(n=>n.type==='button'&&text(n)==='+ 참여자 추가').props.onClick();
  const card=()=>elements(render()).filter(n=>n.props['data-person-index']!==undefined)[i];
  elements(card()).find(n=>n.props.type==='text').props.onChange({target:{value:'로컬 이름'+i}});
  elements(card()).find(n=>n.type==='address-search').props.onChange({label:'로컬 출발',lat:37.5,lng:127});
 }
 tree=render();await tree.props.onSubmit({preventDefault(){}});
 tree=render();const all=text(tree);
 assert.match(all,/참여자 2명을 추가했어요/);
 const list=elements(tree).find(n=>n.props['aria-label']==='방금 추가한 참여자');assert.ok(list,'list of added people');
 const items=elements(list).filter(n=>n.type==='li');assert.equal(items.length,2);
 assert.match(text(items[0]),/서버 민서/);assert.match(text(items[0]),/합성 서울역/);assert.match(text(items[0]),/대중교통/);
 assert.match(text(items[1]),/합성 판교역 → 합성 귀가지/);assert.match(text(items[1]),/자동차/);assert.match(text(items[1]),/대중교통/);
 assert.doesNotMatch(all,/로컬/);assert.doesNotMatch(all,/acct-secret/);assert.doesNotMatch(all,/[·•]/);
 assert.match(all,/참여자 5명/);
 assert.ok(elements(tree).some(n=>n.props.href==='/room/roomSlug/plans/plan-id'));
});

test('success screen without a server summary shows the count only, never the local draft',async()=>{
 const render=manualHarness({ids:['a'],count:1});
 elements(render()).find(n=>n.props.type==='text').props.onChange({target:{value:'로컬 이름'}});
 elements(render()).find(n=>n.type==='address-search').props.onChange({label:'로컬 출발',lat:37.5,lng:127});
 await render().props.onSubmit({preventDefault(){}});
 const all=text(render());assert.match(all,/참여자 1명을 추가했어요/);assert.doesNotMatch(all,/로컬/);
});

function tabsHarness(){
 const states=[];let cursor=0;const pushed=[];
 const react={useRef(v){const i=cursor++;if(!(i in states))states[i]={current:v};return states[i]},useState(v){const i=cursor++;if(!(i in states))states[i]=v;return [states[i],v=>states[i]=v]},useId:()=>'pt',useEffect(){}};
 const {ParticipationTabs}=load('../src/components/ParticipationTabs.tsx',{react,'next/navigation':{useRouter:()=>({push:x=>pushed.push(x)})}});
 return {pushed,render:active=>{cursor=0;return ParticipationTabs({base:'/room/s/plans/p',active,children:'panel-content'})}};
}

test('participation switch is a real tablist with linked panel and roving focus',()=>{
 const {render}=tabsHarness();const tree=render('manual');
 const list=elements(tree).find(n=>n.props.role==='tablist');assert.ok(list);assert.equal(list.props['aria-label'],'참여 방식');
 const tabs=elements(list).filter(n=>n.props.role==='tab');assert.equal(tabs.length,2);
 assert.deepEqual(tabs.map(t=>text(t)),['내 정보로 참여','다른 참여자 추가']);
 assert.deepEqual(tabs.map(t=>t.props['aria-selected']),[false,true]);
 assert.deepEqual(tabs.map(t=>t.props.tabIndex),[-1,0]);
 assert.deepEqual(tabs.map(t=>t.props.href),['/room/s/plans/p/join','/room/s/plans/p/add']);
 const panel=elements(tree).find(n=>n.props.role==='tabpanel');
 for(const t of tabs)assert.equal(t.props['aria-controls'],panel.props.id);
 assert.equal(panel.props['aria-labelledby'],tabs[1].props.id);assert.match(text(panel),/panel-content/);
});

test('arrow, Home and End keys switch mode; selecting the active tab does nothing; leaving panel is inert',()=>{
 for(const [key,expected] of [['ArrowRight','/room/s/plans/p/add'],['ArrowLeft','/room/s/plans/p/add'],['End','/room/s/plans/p/add']]){
  const {render,pushed}=tabsHarness();const tab=elements(render('self')).filter(n=>n.props.role==='tab')[0];
  let prevented=false;tab.props.onKeyDown({key,preventDefault(){prevented=true}});
  assert.deepEqual(pushed,[expected]);assert.ok(prevented);
 }
 const {render,pushed}=tabsHarness();let tabs=elements(render('manual')).filter(n=>n.props.role==='tab');
 tabs[1].props.onClick({preventDefault(){},metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,button:0});
 tabs[1].props.onKeyDown({key:'End',preventDefault(){}});assert.deepEqual(pushed,[]);
 tabs[0].props.onKeyDown({key:'Home',preventDefault(){}});assert.deepEqual(pushed,['/room/s/plans/p/join']);
 const tree=render('manual');tabs=elements(tree).filter(n=>n.props.role==='tab');
 assert.equal(tabs[0].props['aria-selected'],true,'indicator moves immediately to the chosen tab');
 const panel=elements(tree).find(n=>n.props.role==='tabpanel');assert.equal(panel.props.inert,true);assert.match(panel.props.className,/is-leaving/);
 const list=elements(tree).find(n=>n.props.role==='tablist');assert.equal(list.props['data-active'],'self');
});

test('pages keep modes isolated: self tab wraps prefilled JoinForm, manual tab wraps blank ManualParticipantForm',async()=>{
 const deps={'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/auth':{auth:async()=>({user:{id:'owner',name:'합성 닉네임'}})},'@/lib/db/queries':{getRoomBySlug:async()=>({id:'r',name:'모임'})},'@/lib/saved-places/store':{savedPlaceStore:{list:async()=>[{id:'private'}]}},'@/components/JoinForm':{JoinForm:'join-form'},'@/components/ManualParticipantForm':{ManualParticipantForm:'manual-form'},'@/components/ParticipationTabs':{ParticipationTabs:'tabs'}};
 const self=await load('../src/app/room/[slug]/join/page.tsx',deps).default({params:Promise.resolve({slug:'s'})});
 const selfTabs=elements(self).find(n=>n.type==='tabs');assert.equal(selfTabs.props.active,'self');assert.equal(selfTabs.props.base,'/room/s');
 assert.ok(elements(selfTabs.props.children).some(n=>n.type==='join-form'&&n.props.initialName==='합성 닉네임'));
 const manual=await load('../src/app/room/[slug]/add/page.tsx',deps).default({params:Promise.resolve({slug:'s'})});
 const manualTabs=elements(manual).find(n=>n.type==='tabs');assert.equal(manualTabs.props.active,'manual');
 const form=elements(manualTabs.props.children).find(n=>n.type==='manual-form');assert.ok(form);assert.equal(form.props.savedPlaces,undefined);assert.equal(form.props.initialName,undefined);
});

test('shared motion classes are subtle, fast and disabled for reduced motion',async()=>{
 const css=await readFile(new URL('../src/app/globals.css',import.meta.url),'utf8');
 const block=q=>{const start=css.indexOf(q);assert.ok(start>=0,q);let depth=0,i=css.indexOf('{',start);const from=i;for(;i<css.length;i++){if(css[i]==='{')depth++;else if(css[i]==='}'&&--depth===0)break;}return css.slice(from,i);};
 const motion=block('@media (prefers-reduced-motion: no-preference) {\n  /* Interaction motion');
 for(const cls of ['.primary-button','.secondary-button','.icon-button','.tab-link','.segmented-tab','.segmented-indicator','.tab-panel','.enter-card'])assert.ok(motion.includes(cls),cls);
 assert.match(motion,/:active/);assert.match(motion,/scale\(/);
 for(const ms of motion.match(/\d+ms/g))assert.ok(+ms.slice(0,-2)>=100&&+ms.slice(0,-2)<=220,ms);
 const reduce=block('@media (prefers-reduced-motion: reduce) {\n  /* Interaction motion');
 assert.match(reduce,/transition: none/);assert.match(reduce,/animation: none/);assert.match(reduce,/transform: none/);
 const outside=css.replace(motion,'').replace(reduce,'');assert.doesNotMatch(outside,/\.segmented-indicator[^{]*\{[^}]*transition/);
});
