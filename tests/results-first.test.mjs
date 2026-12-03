import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
const params=Promise.resolve({slug:'synthetic'});
function deps(status='cached',candidates=[{id:'c',name:'합성 식당',etas:[],maxMinutes:40}]) { return {'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/lib/db/queries':{getRoomBySlug:async()=>({id:'r',name:'합성 모임'}),listParticipants:async()=>[{id:'a'},{id:'b'}]},'@/lib/protections/results':{storedResults:async()=>({status,candidates,computedAt:status==='cached'?'2026-12-01T00:00:00Z':undefined})},'@/components/ShareLink':{ShareLink:'share'},'@/components/CandidateCard':{CandidateCard:'candidate'},'@/components/KakaoMap':{KakaoMap:'map'},'@/components/CalculateResults':{CalculateResults:'calculate'}}; }
function primaryText(node){ if(!node||typeof node!=='object') return text(node); if(Array.isArray(node)) return node.map(primaryText).join(''); if(node.type==='details') return ''; return primaryText(node.props?.children); }
test('saved recommendations and map precede collapsed algorithm details, with secondary recalculation',async()=>{
 const tree=await load('../src/app/room/[slug]/results/page.tsx',deps()).default({params});const nodes=elements(tree);
 const cards=nodes.findIndex(n=>n.type==='candidate'),map=nodes.findIndex(n=>n.type==='map');
 assert.ok(cards>=0&&map>cards);
 assert.ok(nodes.findIndex(n=>n.type==='details'&&text(n).includes('어떻게'))>map);
 assert.doesNotMatch(primaryText(tree),/외부 API|최적해|1단계|2단계|저장된 결과만/);
 assert.ok(nodes.some(n=>n.type==='details'&&elements(n).some(n=>n.type==='calculate'&&n.props.hasSavedResult)));
});
test('missing recommendation has clear initial heading and one explicit calculate action; empty computed result differs',async()=>{
 const missing=await load('../src/app/room/[slug]/results/page.tsx',deps('missing',[])).default({params});
 assert.match(primaryText(missing),/아직 추천 장소를 찾지 않았어요/);
 assert.equal(elements(missing).filter(n=>n.type==='calculate').length,1);
 assert.equal(elements(missing).filter(n=>n.type==='map').length,0);
 const empty=await load('../src/app/room/[slug]/results/page.tsx',deps('cached',[])).default({params});
 assert.match(primaryText(empty),/조건에 맞는 식당을 찾지 못했어요/);
 assert.doesNotMatch(primaryText(empty),/아직 추천 장소를 찾지 않았어요/);
});
test('limited region coverage remains visible instead of disappearing inside technical details',async()=>{
 const candidates=[{id:'c',etas:[],regionSelection:{partial:true,fallback:false,evaluated:[],selectedIds:[]}}];
 const tree=await load('../src/app/room/[slug]/results/page.tsx',deps('cached',candidates)).default({params});
 assert.match(primaryText(tree),/추천 범위가 제한됐어요/);
});

test('room selection lookup runs once and unavailable storage never offers a calculation',async()=>{
 let calls=0; const d=deps(); d['@/lib/protections/results'].roomStoredResults=async(_r,p)=>{calls++;assert.equal(p.length,2);return {status:'unavailable',candidates:[]}};
 const tree=await load('../src/components/PlanDetail.tsx',d).default({params});
 assert.match(text(tree),/저장된 추천을 확인하지 못했어요/);
 assert.equal(elements(tree).filter(n=>n.type==='calculate').length,0);assert.equal(calls,1);
});
