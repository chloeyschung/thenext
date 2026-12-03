import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

function shareHarness(navigator) {
  const states=[]; let cursor=0;
  const { ShareLink }=load('../src/components/ShareLink.tsx', {
    react: { useRef(v) { const i=cursor++; if (!(i in states)) states[i]={current:v}; return states[i]; }, useState(v) { const i=cursor++; if (!(i in states)) states[i]=v; return [states[i],v=>states[i]=v]; }, useCallback: f=>f, useSyncExternalStore: (_s,get)=>get() },
    'next/navigation': { useRouter: ()=>({refresh(){}}) },
  }, { navigator, window:{ location:{origin:'https://example.com'} }, setTimeout(){} });
  return ()=>{ cursor=0; return ShareLink({slug:'aB234xyz'}); };
}
test('share uses full invitation URL, blocks duplicate clicks and falls back to clipboard', async ()=>{
  let release; let calls=0; let copied;
  const render=shareHarness({ share: async data=>{calls++; assert.equal(data.url,'https://example.com/room/aB234xyz/join'); await new Promise(r=>release=r);}, clipboard:{writeText:async url=>copied=url} });
  const button=elements(render()).find(n=>n.type==='button' && text(n)==='참여 링크 공유');
  assert.ok(button);
  const pending=button.props.onClick(); const duplicate=button.props.onClick();
  await duplicate; assert.equal(calls,1); release(); await pending;
  const fallback=shareHarness({share:async()=>{throw Error('unsupported')},clipboard:{writeText:async url=>copied=url}});
  await elements(fallback()).find(n=>n.type==='button').props.onClick();
  assert.equal(copied,'https://example.com/room/aB234xyz/join'); assert.match(text(fallback()),/복사했어요/);
});
test('share cancellation stays quiet and clipboard denial exposes selectable URL with honest error', async ()=>{
  let copies=0;
  const cancel=shareHarness({share:async()=>{throw Object.assign(Error(),{name:'AbortError'})},clipboard:{writeText:async()=>copies++}});
  await elements(cancel()).find(n=>n.type==='button').props.onClick(); assert.equal(copies,0);
  const denied=shareHarness({clipboard:{writeText:async()=>{throw Error('denied')}}});
  await elements(denied()).find(n=>n.type==='button').props.onClick();
  assert.ok(elements(denied()).some(n=>n.type==='input' && n.props.readOnly && n.props.value.endsWith('/join')));
  assert.match(text(denied()),/직접 복사/);
});
test('room has inline accessible participant add link and only true association receives member badge', async ()=>{
  const {default: Room}=load('../src/components/PlanDetail.tsx', {
    '@/lib/protections/results': { roomStoredResults: async () => ({status: 'missing', candidates: []}) },
    'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/components/ShareLink':{ShareLink:'share-link'},
    '@/lib/db/queries':{getRoomBySlug:async()=>({id:'room',name:'금요일'}),listParticipants:async()=>[
      {id:'1',name:'회원',isMember:true},{id:'2',name:'대신 추가',isMember:false},{id:'3',name:'기존 기록'}
    ]}
  });
  const tree=await Room({params:Promise.resolve({slug:'aB234xyz'})});
  assert.ok(elements(tree).some(n=>n.props.href==='/room/aB234xyz/add' && n.props['aria-label']==='참여자 추가'));
  assert.equal(elements(tree).filter(n=>n.props['aria-label']==='로그인한 멤버').length,1);
  assert.doesNotMatch(text(tree),/나도 출발지|게스트|비회원|·/);
});
