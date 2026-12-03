import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

function room(saved) {
  let lookups = 0;
  const deps = {
    'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw Error('404'); } },
    '@/components/ShareLink': { ShareLink: 'share' }, '@/components/CalculateResults': { CalculateResults: 'calculate' },
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/lib/protections/results': { storedResults: async (_r, p) => { lookups++; assert.equal(p.length, 2); return saved; } },
  };
  return { page: load('../src/components/PlanDetail.tsx', deps).default, lookups: () => lookups };
}
test('room opens saved regions as a read-only non-prefetched link, even when empty', async () => {
  const f = room({ status: 'cached', candidates: [] });
  const tree = await f.page({ params: Promise.resolve({ slug: 'demo' }) });
  const link = elements(tree).find(n => n.type === 'a' && text(n) === '지역 결과 보기');
  assert.equal(link.props.href, '/room/demo/results'); assert.equal(link.props.prefetch, false);
  assert.equal(elements(tree).filter(n => n.type === 'calculate').length, 0); assert.equal(f.lookups(), 1);
});
test('room missing result exposes the initial POST control directly, never an intermediate result-page link', async () => {
  const tree = await room({ status: 'missing', candidates: [] }).page({ params: Promise.resolve({ slug: 'demo' }) });
  const control = elements(tree).find(n => n.type === 'calculate');
  assert.ok(control); assert.equal(control.props.hasSavedResult, false);
  assert.equal(control.props.resultsHref, '/room/demo/results');
  assert.equal(elements(tree).some(n => n.type === 'a' && n.props.href.includes('/results')), false);
});
test('room storage errors offer read-only retry rather than claiming missing and spending quota', async () => {
  const tree = await room({ status: 'unavailable', candidates: [] }).page({ params: Promise.resolve({ slug: 'demo' }) });
  assert.match(text(tree), /저장된 결과를 확인하지 못했어요/);
  assert.equal(elements(tree).filter(n => n.type === 'calculate').length, 0);
});

test('actual calculate component POSTs once from room, shows pending/error and navigates only after success', async () => {
  const states = []; let cursor = 0; const lock = { current: false }; const routes = []; let requests = 0; let complete;
  const { CalculateResults } = load('../src/components/CalculateResults.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = v; }]; }, useRef: () => lock },
    'next/navigation': { useRouter: () => ({ push: path => routes.push(path), refresh: () => assert.fail('room must navigate to saved result') }) },
  }, { fetch: (_url, init) => { requests++; assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(init.body), { action: 'calculate' }); return new Promise(resolve => { complete = resolve; }); } });
  const render = () => { cursor = 0; return CalculateResults({ slug: 'demo', hasSavedResult: false, resultsHref: '/room/demo/results' }); };
  let tree = render(); assert.equal(requests, 0);
  let button = elements(tree).find(n => n.type === 'button'); const failed = button.props.onClick(); button.props.onClick();
  assert.equal(requests, 1); assert.match(text(render()), /찾는 중/); assert.equal(routes.length, 0);
  complete({ ok: false, json: async () => ({ status: 'unavailable' }) }); await failed;
  assert.match(text(render()), /지금은 만날 지역을 찾지 못했어요/); assert.equal(routes.length, 0);
  button = elements(render()).find(n => n.type === 'button'); const succeeded = button.props.onClick();
  complete({ ok: true, json: async () => ({ status: 'ready', candidates: [] }) }); await succeeded;
  assert.deepEqual(routes, ['/room/demo/results']); assert.equal(requests, 2);
});

test('restaurant finder POSTs once with region and normalized food, then navigates to the saved snapshot URL', async () => {
  const states = []; let cursor = 0; const lock = { current: false }; const routes = []; const bodies = []; let complete;
  const { RestaurantFinder } = load('../src/components/RestaurantFinder.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = v; }]; }, useRef: () => lock },
    'next/navigation': { useRouter: () => ({ push: path => routes.push(path), refresh() {} }) },
  }, { fetch: (url, init) => { bodies.push([url, JSON.parse(init.body)]); return new Promise(resolve => { complete = resolve; }); } });
  const render = () => { cursor = 0; return RestaurantFinder({ slug: 'demo', planId: 'p1', resultsPath: '/room/demo/plans/p1/results', regionId: 'area:2:0', withFoodInput: true, food: '', label: '찾기' }); };
  let tree = render();
  elements(tree).find(n => n.type === 'input').props.onChange({ target: { value: '  쌀 국수 ' } });
  tree = render();
  const submit = elements(tree).find(n => n.type === 'form').props.onSubmit;
  submit({ preventDefault() {} }); submit({ preventDefault() {} });
  assert.equal(bodies.length, 1, 'double submit guarded');
  assert.deepEqual(bodies[0], ['/api/rooms/demo/plans/p1/results', { action: 'restaurants', region: 'area:2:0', food: '쌀 국수' }]);
  assert.match(text(render()), /찾는 중/);
  complete({ ok: true, json: async () => ({ status: 'ready', restaurants: [] }) });
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(routes, ['/room/demo/plans/p1/results?region=area%3A2%3A0&food=%EC%8C%80+%EA%B5%AD%EC%88%98']);
});
