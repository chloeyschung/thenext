import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

function room(saved) {
  let lookups = 0;
  const deps = {
    'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw Error('404'); } },
    '@/components/ShareLink': { ShareLink: 'share' }, '@/components/CalculateResults': { CalculateResults: 'calculate' },
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/lib/protections/results': { roomStoredResults: async () => { lookups++; return saved; } },
  };
  return { page: load('../src/components/PlanDetail.tsx', deps).default, lookups: () => lookups };
}
test('room opens the exact saved station/food selection as a read-only non-prefetched link, even when empty', async () => {
  for (const [options, query] of [[{ kind: 'station' }, 'kind=station'], [{ kind: 'restaurant', food: '한식 & 국수' }, 'kind=restaurant&food=%ED%95%9C%EC%8B%9D+%26+%EA%B5%AD%EC%88%98']]) {
    const f = room({ status: 'cached', candidates: [], options });
    const tree = await f.page({ params: Promise.resolve({ slug: 'demo' }) });
    const link = elements(tree).find(n => n.type === 'a' && text(n) === '추천 결과 보기');
    assert.equal(link.props.href, '/room/demo/results?' + query); assert.equal(link.props.prefetch, false);
    assert.equal(elements(tree).filter(n => n.type === 'calculate').length, 0); assert.equal(f.lookups(), 1);
  }
});
test('room missing result exposes initial POST control directly, never an intermediate result-page link', async () => {
  const tree = await room({ status: 'missing', candidates: [] }).page({ params: Promise.resolve({ slug: 'demo' }) });
  const control = elements(tree).find(n => n.type === 'calculate');
  assert.ok(control); assert.equal(control.props.hasSavedResult, false);
  assert.equal(control.props.resultsHref, '/room/demo/results?kind=restaurant');
  assert.equal(elements(tree).some(n => n.type === 'a' && n.props.href.includes('/results')), false);
});
test('room storage errors offer read-only retry rather than claiming missing and spending quota', async () => {
  const tree = await room({ status: 'unavailable', candidates: [] }).page({ params: Promise.resolve({ slug: 'demo' }) });
  assert.match(text(tree), /저장된 추천을 확인하지 못했어요/);
  assert.equal(elements(tree).filter(n => n.type === 'calculate').length, 0);
});

test('actual calculate component POSTs once from room, shows pending/error and navigates only after success', async () => {
  const states = []; let cursor = 0; const lock = { current: false }; const routes = []; let requests = 0; let complete;
  const { CalculateResults } = load('../src/components/CalculateResults.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = v; }]; }, useRef: () => lock },
    'next/navigation': { useRouter: () => ({ push: path => routes.push(path), refresh: () => assert.fail('room must navigate to saved result') }) },
  }, { fetch: (_url, init) => { requests++; assert.equal(init.method, 'POST'); assert.equal(JSON.parse(init.body).action, 'calculate'); return new Promise(resolve => { complete = resolve; }); } });
  const render = () => { cursor = 0; return CalculateResults({ slug: 'demo', options: { kind: 'restaurant' }, hasSavedResult: false, resultsHref: '/room/demo/results?kind=restaurant' }); };
  let tree = render(); assert.equal(requests, 0);
  let button = elements(tree).find(n => n.type === 'button'); const failed = button.props.onClick(); button.props.onClick();
  assert.equal(requests, 1); assert.match(text(render()), /찾는 중/); assert.equal(routes.length, 0);
  complete({ ok: false, json: async () => ({ status: 'unavailable' }) }); await failed;
  assert.match(text(render()), /지금은 추천 장소를 찾지 못했어요/); assert.equal(routes.length, 0);
  button = elements(render()).find(n => n.type === 'button'); const succeeded = button.props.onClick();
  complete({ ok: true, json: async () => ({ status: 'ready', candidates: [] }) }); await succeeded;
  assert.deepEqual(routes, ['/room/demo/results?kind=restaurant']); assert.equal(requests, 2);
});
