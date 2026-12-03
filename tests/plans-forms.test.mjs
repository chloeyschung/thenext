import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
function hooks(){const states=[];let c=0;return{reset:()=>c=0,react:{useState:v=>{const i=c++;if(!(i in states))states[i]=v;return[states[i],v=>states[i]=v];},useRef:v=>{const i=c++;if(!(i in states))states[i]={current:v};return states[i];}}};}
test('new plan form leaves date unspecified and POSTs once then opens the exact empty plan',async()=>{
 const h=hooks(),calls=[],paths=[]; const{PlanForm}=load('../src/components/PlanForm.tsx',{react:h.react,'next/navigation':{useRouter:()=>({push:p=>paths.push(p),refresh(){}})}},{fetch:async(...x)=>{calls.push(x);return{ok:true,json:async()=>({id:'new-plan'})};}});
 const render=()=>{h.reset();return PlanForm({slug:'roomSlug'});};const tree=render();
 assert.equal(elements(tree).find(n=>n.props.type==='date').props.value,'');assert.equal(elements(tree).find(n=>n.props.type==='time').props.value,'');
 await elements(tree).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 assert.equal(calls[0][0],'/api/rooms/roomSlug/plans');assert.deepEqual(JSON.parse(calls[0][1].body),{name:null,scheduledDate:null,scheduledTime:null});assert.deepEqual(paths,['/room/roomSlug/plans/new-plan']);
});
test('room invite save never submits attendance or silently creates a plan, server errors retain retry',async()=>{
 const h=hooks(),calls=[];let ok=false; const{RoomInvite}=load('../src/components/RoomInvite.tsx',{react:h.react,'@/lib/meetings/recent':{rememberRoom:()=>assert.fail('account must not write guest history')}},{fetch:async(...x)=>{calls.push(x);return{ok};}});
 const render=()=>{h.reset();return RoomInvite({slug:'roomSlug',name:'모임',signedIn:true});};
 await elements(render()).find(n=>n.type==='button').props.onClick();assert.match(text(render()),/저장하지 못했어요/);
 ok=true;await elements(render()).find(n=>n.type==='button').props.onClick();assert.match(text(render()),/내 모임에 저장했어요/);assert.ok(calls.every(x=>x[0]==='/api/rooms/roomSlug/membership'));
});
