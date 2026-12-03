import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load,elements,text} from './helpers.mjs';
import * as options from '../src/lib/midpoint/options.ts';
const params=Promise.resolve({slug:'synthetic'});
const region={id:'area:0:0',name:'합성동 일대',lat:37.5,lng:127,source:'area',basis:'commercial',etas:[{participantId:'a',participantName:'A',minutes:40,estimated:false,transportMode:'transit',outbound:{transportMode:'transit',minutes:20,estimated:false},homeward:{transportMode:'transit',minutes:20,estimated:false}}],maxMinutes:40,totalMinutes:40};
function deps(status='cached',candidates=[region]) { return {'@/lib/midpoint/options':options,'next/link':{default:'a'},'next/navigation':{notFound(){throw Error('404')}},'@/lib/db/queries':{getRoomBySlug:async()=>({id:'r',name:'합성 모임'}),listParticipants:async()=>[{id:'a'},{id:'b'}]},'@/lib/protections/results':{storedResults:async()=>({status,candidates,computedAt:status==='cached'?'2026-12-01T00:00:00Z':undefined}),storedRestaurants:async()=>assert.fail('no region selected')},'@/components/ShareLink':{ShareLink:'share'},'@/components/RegionCard':{RegionCard:'region'},'@/components/KakaoMap':{KakaoMap:'map'},'@/components/CalculateResults':{CalculateResults:'calculate'},'@/components/RestaurantFinder':{RestaurantFinder:'finder'}}; }
function primaryText(node){ if(!node||typeof node!=='object') return text(node); if(Array.isArray(node)) return node.map(primaryText).join(''); if(node.type==='details') return ''; return primaryText(node.props?.children); }
test('saved regions and map precede collapsed algorithm details, with secondary recalculation',async()=>{
 const tree=await load('../src/app/room/[slug]/results/page.tsx',deps()).default({params});const nodes=elements(tree);
 const cards=nodes.findIndex(n=>n.type==='region'),map=nodes.findIndex(n=>n.type==='map');
 assert.ok(cards>=0&&map>cards);
 assert.ok(nodes.findIndex(n=>n.type==='details'&&text(n).includes('어떻게'))>map);
 assert.doesNotMatch(primaryText(tree),/외부 API|최적해|1단계|2단계|저장된 결과만/);
 assert.ok(nodes.some(n=>n.type==='details'&&elements(n).some(n=>n.type==='calculate'&&n.props.hasSavedResult)));
});
test('missing regions have a clear initial heading and one explicit calculate action; empty computed result differs',async()=>{
 const missing=await load('../src/app/room/[slug]/results/page.tsx',deps('missing',[])).default({params});
 assert.match(primaryText(missing),/아직 만날 지역을 찾지 않았어요/);
 assert.equal(elements(missing).filter(n=>n.type==='calculate').length,1);
 assert.equal(elements(missing).filter(n=>n.type==='map').length,0);
 const empty=await load('../src/app/room/[slug]/results/page.tsx',deps('cached',[])).default({params});
 assert.match(primaryText(empty),/비교할 지역을 찾지 못했어요/);
 assert.doesNotMatch(primaryText(empty),/아직 만날 지역을 찾지 않았어요/);
});
test('estimated legs keep a visible quality warning outside collapsed details',async()=>{
 const estimated={...region,etas:[{...region.etas[0],estimated:true,estimateReason:'quota'}]};
 const tree=await load('../src/app/room/[slug]/results/page.tsx',deps('cached',[estimated])).default({params});
 assert.match(primaryText(tree),/추정치/);
});
test('plan room lookup runs once and unavailable storage never offers a calculation',async()=>{
 let calls=0; const d=deps(); d['@/lib/protections/results'].storedResults=async(_r,p)=>{calls++;assert.equal(p.length,2);return {status:'unavailable',candidates:[]}};
 const tree=await load('../src/components/PlanDetail.tsx',d).default({params});
 assert.match(text(tree),/저장된 결과를 확인하지 못했어요/);
 assert.equal(elements(tree).filter(n=>n.type==='calculate').length,0);assert.equal(calls,1);
});
