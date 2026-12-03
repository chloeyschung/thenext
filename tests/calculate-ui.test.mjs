import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';
import * as options from '../src/lib/midpoint/options.ts';

function component(saved = false) {
  const states = []; let cursor = 0; let requests = 0; let refreshed = 0; let finish;
  const lock = { current: false };
  const { CalculateResults } = load('../src/components/CalculateResults.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = value; }]; }, useRef: () => lock },
    'next/navigation': { useRouter: () => ({ refresh() { refreshed++; } }) },
  }, { fetch: (_url, init) => { requests++; assert.equal(init.method, 'POST'); assert.deepEqual(JSON.parse(init.body), { action: saved ? 'recalculate' : 'calculate' }); return new Promise(resolve => { finish = resolve; }); } });
  return { render() { cursor = 0; return CalculateResults({ slug: 'demo', hasSavedResult: saved }); },
    requests: () => requests, refreshed: () => refreshed, finish: (ok) => finish({ ok, json: async () => ok ? { status: 'ready' } : { message: '오프라인 계산 실패' } }) };
}

test('initial calculate never runs on render and only explicit click POSTs with pending spinner and double-click guard', async () => {
  const f = component(); let tree = f.render(); assert.equal(f.requests(), 0); assert.match(text(tree), /만날 지역 찾기/);
  const button = elements(tree).find(n => n.type === 'button');
  const waiting = button.props.onClick(); button.props.onClick();
  tree = f.render(); assert.equal(f.requests(), 1); assert.match(text(tree), /찾는 중/);
  assert.equal(elements(tree).find(n => n.type === 'button').props.disabled, true);
  assert.ok(elements(tree).some(n => n.props?.className?.includes('spinner')));
  f.finish(true); await waiting; assert.equal(f.refreshed(), 1);
});

test('recalculate warns before provider calls, cancellation is free and failure keeps prior results visible', async () => {
  const f = component(true); let tree = f.render(); assert.match(text(tree), /지역 다시 찾기/);
  elements(tree).find(n => n.type === 'button').props.onClick(); tree = f.render();
  assert.match(text(tree), /기존 결과/); assert.match(text(tree), /외부 API.*호출/); assert.equal(f.requests(), 0);
  elements(tree).find(n => n.type === 'button' && text(n) === '취소').props.onClick();
  assert.equal(f.requests(), 0); tree = f.render();
  elements(tree).find(n => n.type === 'button').props.onClick(); tree = f.render();
  const waiting = elements(tree).find(n => n.type === 'button' && text(n) === '새로 찾기').props.onClick();
  assert.equal(f.requests(), 1); f.finish(false); await waiting; tree = f.render();
  assert.equal(f.refreshed(), 0); assert.match(text(tree), /지금은 만날 지역을 찾지 못했어요/); assert.match(text(tree), /기존 결과.*유지/);
});

test('missing stored regions have one readable CTA; saved timestamp is the actual Korean calculation time, not visit time', async () => {
  let status = 'missing'; let calls = 0;
  const { default: page } = load('../src/app/room/[slug]/results/page.tsx', {
    '@/lib/midpoint/options': options,
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/lib/protections/results': { storedResults: async () => { calls++; return { status, candidates: [], computedAt: status === 'cached' ? '2026-11-29T00:12:34.000Z' : undefined }; }, storedRestaurants: async () => assert.fail('no region selected') },
    '@/components/CalculateResults': { CalculateResults: 'calculate-results' }, '@/components/KakaoMap': { KakaoMap: 'map' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => {} },
  });
  const params = Promise.resolve({ slug: 'demo' });
  let tree = await page({ params }); let nodes = elements(tree);
  assert.ok(nodes.find(n => n.type === 'calculate-results' && n.props.hasSavedResult === false));
  assert.equal(nodes.some(n => n.type === 'map'), false);
  status = 'cached'; tree = await page({ params, searchParams: Promise.resolve({ kind: 'restaurant', food: ' 한식 ' }) }); nodes = elements(tree);
  assert.ok(nodes.find(n => n.type === 'calculate-results' && n.props.hasSavedResult));
  const time = nodes.find(n => n.type === 'time'); assert.equal(time.props.dateTime, '2026-11-29T00:12:34.000Z');
  assert.match(text(tree), /계산 시각/); assert.match(text(tree), /2026년 11월 29일/); assert.match(text(tree), /한국시간/);
  assert.doesNotMatch(text(tree), /10분|최근.*이내/);
  assert.equal(calls, 2);
});
