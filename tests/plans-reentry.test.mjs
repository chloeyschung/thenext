import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements} from './helpers.mjs';
const planId='22222222-2222-4222-8222-222222222222';
test('guest room and exact plan reentry remain bounded, sanitized, distinct from coordinates/private account data',()=>{
 const{rememberRoom,readRecentRooms}=load('../src/lib/meetings/recent.ts');let value=null;const storage={getItem:()=>value,setItem:(_k,v)=>value=v};
 assert.ok(rememberRoom({slug:'roomSlug',name:'모임',planId,lat:37,home:'secret'},storage,100));
 assert.deepEqual(JSON.parse(value),[{slug:'roomSlug',name:'모임',planId,visitedAt:100}]);
 assert.equal(rememberRoom({slug:'roomSlug',name:'모임',planId:'../../account'},storage,200),false);
 assert.equal(readRecentRooms(storage,201)[0].planId,planId);
 assert.ok(rememberRoom({slug:'roomSlug',name:'모임'},storage,202)); assert.equal(readRecentRooms(storage,203)[0].planId,undefined,'room invite history is not attendance');
});
test('plan self submission stays in the exact plan, manual remains private and navigation suppresses tabs',async()=>{
 let c=0;const states=[],calls=[];const{JoinForm}=load('../src/components/JoinForm.tsx',{react:{useState:v=>{const i=c++;if(!(i in states))states[i]=v;return[states[i],v=>states[i]=v];},useRef:v=>({current:v})},'next/link':{default:'a'},'@/components/AddressSearchInput':{AddressSearchInput:'address'},'@/components/TransportModeToggle':{TransportModeToggle:'mode'},'@/components/ShareLink':{ShareLink:'share'},'@/lib/meetings/recent':{rememberRoom:x=>{calls.push(['history',x]);return true;}}},{fetch:async(...x)=>{calls.push(x);return{ok:true,json:async()=>({roomName:'모임'})};}});
 const render=()=>{c=0;return JoinForm({slug:'roomSlug',planId});};let tree=render();elements(tree).find(n=>n.props.type==='text').props.onChange({target:{value:'본인'}});elements(tree).find(n=>n.type==='address').props.onChange({label:'출발',lat:37,lng:127});
 tree=render();await elements(tree).find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
 assert.equal(calls[0][0],`/api/rooms/roomSlug/plans/${planId}/participants`);assert.equal(calls[1][1].planId,planId);
 const done=render();assert.ok(elements(done).some(n=>n.props.href===`/room/roomSlug/plans/${planId}`));
 const{BottomNav}=load('../src/components/BottomNav.tsx',{'next/link':{default:'a'},'next/navigation':{usePathname:()=>`/room/roomSlug/plans/${planId}/join`}});assert.equal(BottomNav(),null);
});
