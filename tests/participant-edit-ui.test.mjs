import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
import {canManageParticipant} from '../src/lib/participants/input.ts';

test('only the linked account manages its own row; unlinked rows follow the room link',()=>{
 assert.equal(canManageParticipant(null,undefined),true);
 assert.equal(canManageParticipant(null,'anyone'),true);
 assert.equal(canManageParticipant('real-user','real-user'),true);
 assert.equal(canManageParticipant('real-user','other-user'),false);
 assert.equal(canManageParticipant('real-user',undefined),false);
 assert.equal(canManageParticipant('real-user',''),false);
});

const planId='22222222-2222-4222-8222-222222222222';
const people=[
 {id:'m',name:'회원',isMember:true,canEdit:false,addressLabel:'합성 출발',lat:37.5,lng:127,transportMode:'transit'},
 {id:'g',name:'손님',isMember:false,canEdit:true,addressLabel:'합성 강남',lat:37.4,lng:127.1,transportMode:'car',homeAddressLabel:'합성 판교',homeLat:37.3,homeLng:127.2,returnTransportMode:'transit'},
];
test('plan page passes the session viewer and mounts actions only on manageable rows',async()=>{
 const calls=[];
 const {default:Plan}=load('../src/components/PlanDetail.tsx',{
  'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/components/ShareLink':{ShareLink:'share'},
  '@/auth':{auth:async()=>({user:{id:'viewer'}})},'@/components/ParticipantActions':{ParticipantActions:'participant-actions'},
  '@/lib/db/queries':{getRoomPlan:async()=>({id:planId,roomId:'room',name:'저녁',scheduledDate:null,scheduledTime:null}),listParticipants:async(...x)=>{calls.push(x);return people;}},
  '@/lib/protections/results':{roomStoredResults:async()=>({status:'missing',candidates:[]})},
 });
 const tree=await Plan({params:Promise.resolve({slug:'roomSlug',planId})});
 assert.deepEqual(calls[0],['room',planId,'viewer']);
 const actions=elements(tree).filter(n=>n.type==='participant-actions');
 assert.equal(actions.length,1);
 assert.equal(actions[0].props.participant.id,'g');assert.equal(actions[0].props.slug,'roomSlug');assert.equal(actions[0].props.planId,planId);
 assert.equal(actions[0].props.participant.canEdit,undefined,'client gets only travel fields');
 assert.equal(elements(tree).filter(n=>n.props['aria-label']==='로그인한 멤버').length,1);
});

function harness({respond}={}){
 const states=[];let cursor=0;const requests=[];let refreshed=0;let release=null;
 const react={useRef(v){const i=cursor++;if(!(i in states))states[i]={current:v};return states[i]},useState(v){const i=cursor++;if(!(i in states))states[i]=typeof v==='function'?v():v;return [states[i],n=>states[i]=typeof n==='function'?n(states[i]):n]},useId:()=>'pid'};
 const fields=load('../src/components/ParticipantFields.tsx',{react,'@/components/AddressSearchInput':{AddressSearchInput:'address-search'},'@/components/TransportModeToggle':{TransportModeToggle:'mode-toggle'}});
 const {ParticipantActions}=load('../src/components/ParticipantActions.tsx',{react,'next/navigation':{useRouter:()=>({refresh:()=>refreshed++})},'@/components/ParticipantFields':fields},{crypto,Error,fetch:async(url,o)=>{requests.push({url,method:o.method,headers:o.headers,body:o.body&&JSON.parse(o.body)});await new Promise(r=>release=r);return respond?respond():Response.json({message:'ok'});}});
 const render=()=>{cursor=0;return ParticipantActions({slug:'roomSlug',planId,participant:people[1]});};
 return {render,requests,get refreshed(){return refreshed},release:()=>release?.()};
}
const button=(tree,label)=>elements(tree).find(n=>n.type==='button'&&(n.props['aria-label']===label||text(n)===label));

test('edit opens a prefilled shared form keeping independent homeward and modes, then PATCHes once',async()=>{
 const h=harness();
 let tree=h.render();
 assert.ok(button(tree,'손님 수정'));assert.ok(button(tree,'손님 삭제'));
 button(tree,'손님 수정').props.onClick();tree=h.render();
 const fields=elements(tree).filter(n=>n.type==='address-search');
 assert.equal(fields[0].props.value.label,'합성 강남');assert.equal(fields[1].props.value.label,'합성 판교');
 const modes=elements(tree).filter(n=>n.type==='mode-toggle').map(n=>n.props.value);assert.deepEqual(modes,['car','transit']);
 assert.equal(elements(tree).find(n=>n.props.type==='checkbox').props.checked,false);
 assert.equal(elements(tree).find(n=>n.props.type==='text').props.value,'손님');
 elements(tree).find(n=>n.props.type==='text').props.onChange({target:{value:'  새 손님 '}});
 tree=h.render();const form=elements(tree).find(n=>n.type==='form');
 const pending=form.props.onSubmit({preventDefault(){}});await form.props.onSubmit({preventDefault(){}});
 assert.equal(h.requests.length,1);
 tree=h.render();assert.match(text(tree),/저장 중/);assert.ok(elements(tree).find(n=>n.props.type==='submit').props.disabled);
 h.release();await pending;
 assert.equal(h.requests[0].method,'PATCH');assert.equal(h.requests[0].url,`/api/rooms/roomSlug/plans/${planId}/participants/g`);
 assert.deepEqual(h.requests[0].body,{name:'새 손님',addressLabel:'합성 강남',lat:37.4,lng:127.1,transportMode:'car',homeAddressLabel:'합성 판교',homeLat:37.3,homeLng:127.2,returnTransportMode:'transit'});
 assert.equal(h.refreshed,1);assert.equal(elements(h.render()).find(n=>n.type==='form'),undefined);
});

test('delete asks to confirm by name, cancel sends nothing, confirm sends one DELETE',async()=>{
 const h=harness();
 let tree=h.render();button(tree,'손님 삭제').props.onClick();tree=h.render();
 assert.match(text(tree),/손님님을 삭제할까요\?/);
 button(tree,'취소').props.onClick();tree=h.render();
 assert.doesNotMatch(text(tree),/삭제할까요/);assert.equal(h.requests.length,0);
 button(tree,'손님 삭제').props.onClick();tree=h.render();
 const confirm=button(tree,'삭제하기');const pending=confirm.props.onClick();confirm.props.onClick();
 assert.equal(h.requests.length,1);assert.match(text(h.render()),/삭제 중/);
 h.release();await pending;
 assert.equal(h.requests[0].method,'DELETE');assert.equal(h.requests[0].body,undefined);assert.equal(h.refreshed,1);
});

test('failed delete keeps the confirmation open with an alert and allows retry',async()=>{
 const h=harness({respond:()=>Response.json({message:'본인 계정으로 로그인해야 바꿀 수 있어요.'},{status:403})});
 let tree=h.render();button(tree,'손님 삭제').props.onClick();tree=h.render();
 const pending=button(tree,'삭제하기').props.onClick();h.release();await pending;
 tree=h.render();
 assert.equal(elements(tree).find(n=>n.props.role==='alert')&&text(elements(tree).find(n=>n.props.role==='alert')),'본인 계정으로 로그인해야 바꿀 수 있어요.');
 assert.ok(button(tree,'삭제하기'));assert.equal(button(tree,'삭제하기').props.disabled,false);
 assert.doesNotMatch(text(tree),/·/);
});
