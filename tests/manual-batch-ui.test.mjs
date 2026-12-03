import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
test('manual form adds independent removable people, retains retry UUID, then starts fresh after success',async()=>{
 const states=[];let cursor=0;const requests=[];let fail=true,release;
 const react={useEffect(){},useRef(v){const i=cursor++;if(!(i in states))states[i]={current:v};return states[i]},useState(v){const i=cursor++;if(!(i in states))states[i]=typeof v==='function'?v():v;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v]}};
 const fieldDeps={react,'@/components/AddressSearchInput':{AddressSearchInput:'address-search'},'@/components/TransportModeToggle':{TransportModeToggle:'mode-toggle'}};
 const {ManualParticipantForm}=load('../src/components/ManualParticipantForm.tsx',{
 react,'@/components/ParticipantFields':load('../src/components/ParticipantFields.tsx',fieldDeps),'next/link':{default:'a'},'@/components/AddressSearchInput':{AddressSearchInput:'address-search'},'@/components/TransportModeToggle':{TransportModeToggle:'mode-toggle'},'@/components/ShareLink':{ShareLink:'share-link'},'@/lib/meetings/recent':{rememberRoom:()=>true},
 },{crypto,Error,fetch:async(url,o)=>{requests.push({url,body:JSON.parse(o.body)});await new Promise(r=>release=r);if(fail)throw Error('연결 실패');return Response.json({ids:['a','b'],count:2})}});
 const render=()=>{cursor=0;return ManualParticipantForm({slug:'roomSlug',planId:'plan-id'})};
 const buttons=t=>elements(t).filter(n=>n.type==='button');
 let tree=render();buttons(tree).find(n=>text(n)==='+ 참여자 추가').props.onClick();
 tree=render();
 // Component uses a shared field component; replace it with a transparent harness.
 const cards=()=>elements(render()).filter(n=>n.props['data-person-index']!==undefined);
 assert.equal(cards().length,2);
 for(let i=0;i<2;i++){
  let card=cards()[i];elements(card).find(n=>n.props.type==='text').props.onChange({target:{value:i?'두번째':'첫번째'}});
  card=cards()[i];elements(card).find(n=>n.type==='address-search').props.onChange({label:i?'부산역':'서울역',lat:37.5+i/10,lng:127});
 }
 tree=render();assert.match(text(tree),/참여자 2명 추가하기/);
 const pending=tree.props.onSubmit({preventDefault(){}});await tree.props.onSubmit({preventDefault(){}});assert.equal(requests.length,1);release();await pending;
 assert.match(text(render()),/연결 실패/);
 fail=false;tree=render();const retry=tree.props.onSubmit({preventDefault(){}});release();await retry;
 assert.equal(requests[0].body.requestId,requests[1].body.requestId);assert.equal(requests[0].body.participants[1].addressLabel,'부산역');
 assert.match(text(render()),/참여자 2명을 추가했어요/);
 buttons(render()).find(n=>text(n)==='+ 다른 참여자 추가').props.onClick();
 assert.equal(cards().length,1);assert.equal(elements(cards()[0]).find(n=>n.props.type==='text').props.value,'');
 assert.ok(elements(render()).some(n=>n.props.type==='submit'&&n.props.disabled));
});
