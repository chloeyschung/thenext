import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';
const rooms = [
  { slug:'aB234xyz', name:'대학원 스터디', participantCount:2, updatedAt:'2026-11-30T01:02:00.000Z' },
  { slug:'cD234xyz', name:'Friday Lunch', participantCount:1, updatedAt:'2026-11-29T09:00:00.000Z' },
  { slug:'eF234xyz', name:null, participantCount:0, updatedAt:'2026-11-28T00:00:00.000Z' },
];
function setup(meetings=rooms) {
  let query=''; const { MeetingList } = load('../src/components/MeetingList.tsx', {
    react:{useState:initial=>[query||initial,value=>{query=value;}],useId:()=> 'meeting-search'}, 'next/link':{default:'a'},
  });
  return {render:()=>MeetingList({meetings})};
}
test('account meeting list searches all names with Korean whitespace/case normalization and an accessible clear action', () => {
  const f=setup();let tree=f.render();
  assert.equal(elements(tree).filter(n=>n.type==='li').length,3);
  assert.match(text(tree),/최근 업데이트순/);assert.match(text(tree),/3개 모임/);
  const search=elements(tree).find(n=>n.type==='input');assert.equal(search.props.type,'search');
  assert.ok(elements(tree).some(n=>n.type==='label'&&n.props.htmlFor===search.props.id));
  search.props.onChange({target:{value:'  대 학원   스터디  '}});tree=f.render();
  assert.equal(elements(tree).filter(n=>n.type==='li').length,1);assert.match(text(tree),/대학원 스터디/);assert.match(text(tree),/전체 3개/);
  elements(tree).find(n=>n.type==='input').props.onChange({target:{value:'frIDAY   lunch'}});tree=f.render();assert.match(text(tree),/Friday Lunch/);
  elements(tree).find(n=>n.type==='input').props.onChange({target:{value:'없는 검색'}});tree=f.render();
  assert.match(text(tree),/일치하는 모임이 없어요/);assert.doesNotMatch(text(tree),/아직 모임이 없어요/);
  elements(tree).find(n=>n.type==='button'&&n.props['aria-label']==='검색어 지우기').props.onClick();tree=f.render();
  assert.equal(elements(tree).filter(n=>n.type==='li').length,3);
});
test('rows show persisted Korean update dates and safe non-prefetched room links; empty account differs from no search match', () => {
  const tree=setup().render();const times=elements(tree).filter(n=>n.type==='time');assert.equal(times.length,3);
  assert.equal(times[0].props.dateTime,rooms[0].updatedAt);assert.match(text(times[0]),/2026. 11. 30./);assert.match(text(tree),/업데이트/);
  for(const link of elements(tree).filter(n=>n.type==='a'))assert.equal(link.props.prefetch,false);
  assert.match(text(setup([]).render()),/아직 모임이 없어요/);
});
test('meeting page has a single compact heading and keeps creation reachable without duplicate section heading', () => {
  const {default:Page}=load('../src/app/meetings/page.tsx',{'next/link':{default:'a'},'@/components/MeetingsSection':{MeetingsSection:'meetings'}});
  const tree=Page();const nodes=elements(tree);assert.equal(nodes.filter(n=>n.type==='h1').length,1);
  assert.equal(nodes.find(n=>n.type==='meetings').props.showHeading,false);
  assert.ok(nodes.find(n=>n.type==='a'&&n.props.href==='/#create-meeting'));
  assert.doesNotMatch(text(tree),/다시 이어가는 만남/);
});
