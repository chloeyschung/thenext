import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

test('manual participant form preserves separate travel fields, submits once, reports errors and retries', async()=>{
  const states=[];let cursor=0;let calls=0;let sent;let release;
  const {JoinForm}=load('../src/components/JoinForm.tsx',{
    react:{useRef(v){const i=cursor++;if(!(i in states))states[i]={current:v};return states[i]},useState(v){const i=cursor++;if(!(i in states))states[i]=v;return [states[i],v=>states[i]=v]}},
    'next/link':{default:'a'},'@/components/AddressSearchInput':{AddressSearchInput:'address-search'},'@/components/TransportModeToggle':{TransportModeToggle:'mode-toggle'},'@/components/ShareLink':{ShareLink:'share-link'},'@/lib/meetings/recent':{rememberRoom:()=>true},
  },{fetch:async(_url,options)=>{calls++;sent=JSON.parse(options.body);await new Promise(r=>release=r);return calls===1?Response.json({message:'잠시 후 다시 시도해주세요.'},{status:503}):Response.json({savedToAccount:true})}});
  const render=()=>{cursor=0;return JoinForm({slug:'aB234xyz',participationSource:'manual'})};
  let tree=render();assert.equal(elements(tree).find(n=>n.props.type==='submit').props.disabled,true);
  elements(tree).find(n=>n.props.type==='text').props.onChange({target:{value:'친구'}});
  elements(tree).find(n=>n.type==='address-search').props.onChange({label:'출발',lat:37.5,lng:127});
  elements(tree).find(n=>n.props.type==='checkbox').props.onChange({target:{checked:false}});
  tree=render();assert.equal(elements(tree).find(n=>n.props.type==='submit').props.disabled,true);
  elements(tree).filter(n=>n.type==='address-search')[1].props.onChange({label:'귀가',lat:37.6,lng:127.1});
  elements(tree).filter(n=>n.type==='mode-toggle')[1].props.onChange('car');
  tree=render();const handler=tree.props.onSubmit;
  const pending=handler({preventDefault(){}});const duplicate=handler({preventDefault(){}});assert.equal(calls,1);
  assert.equal(sent.participationSource,'manual');assert.equal(sent.homeAddressLabel,'귀가');assert.equal(sent.returnTransportMode,'car');assert.equal(sent.transportMode,'transit');
  assert.match(text(render()),/추가 중/);release();await pending;await duplicate;
  assert.ok(elements(render()).some(n=>n.props.role==='alert'));
  tree=render();const retry=tree.props.onSubmit({preventDefault(){}});release();await retry;
  assert.match(text(render()),/참여자를 추가했어요/);assert.equal(calls,2);
});
test('direct manual route reuses form without private saved places and has explicit back navigation',async()=>{
  const {default:Add}=load('../src/app/room/[slug]/add/page.tsx',{
    'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/components/ManualParticipantForm':{ManualParticipantForm:'join-form'},'@/lib/db/queries':{getRoomBySlug:async()=>({id:'room',name:'모임'})}
  });
  const tree=await Add({params:Promise.resolve({slug:'aB234xyz'})});
  const form=elements(tree).find(n=>n.type==='join-form');assert.equal(form.props.initialName,undefined);assert.equal(form.props.savedPlaces,undefined);
  assert.ok(elements(tree).some(n=>n.props.href==='/room/aB234xyz'));
});
