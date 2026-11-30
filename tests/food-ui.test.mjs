import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';
import * as options from '../src/lib/midpoint/options.ts';
import { NextResponse } from 'next/server.js';
const params = Promise.resolve({ slug: 'demo' });
const selection = { evaluated: [{ id: 'r', name: '검증역', maxMinutes: 42, etas: [{ estimated: false }] }], selectedIds: ['r'], fallback: false, partial: false };
function setup() {
  const calls = [];
  const deps = {
    '@/lib/midpoint/options': options,
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/lib/protections/results': { protectedResults: async (_r, _p, o) => { calls.push(o); return { status: 'ready', candidates: [{ id: 'c', etas: [], regionSelection: selection }] }; } },
    '@/components/CandidateCard': { CandidateCard: 'card' }, '@/components/KakaoMap': { KakaoMap: 'map' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => {} }, 'next/server': { NextResponse },
  };
  return { calls, page: load('../src/app/room/[slug]/results/page.tsx', deps).default, GET: load('../src/app/api/rooms/[slug]/results/route.ts', deps).GET };
}
test('page and API share normalized food validation, reject duplicates/oversize/station food before any work', async () => {
  const { page, GET, calls } = setup();
  await page({ params, searchParams: Promise.resolve({ food: ' 한식  국수 ' }) });
  const response = await GET(new Request('https://local/results?food='+encodeURIComponent(' 한식  국수 ')), { params });
  assert.equal(response.status, 200); assert.deepEqual(calls, [{ kind: 'restaurant', food: '한식 국수' }, { kind: 'restaurant', food: '한식 국수' }]);
  assert.equal((await response.json()).food, '한식 국수');
  for (const [query, search] of [
    ['food=한식&food=중식', { food: ['한식', '중식'] }],
    ['food='+ 'a'.repeat(41), { food: 'a'.repeat(41) }],
    ['kind=station&food=한식', { kind: 'station', food: '한식' }],
    ['food=%0A한식', { food: '\n한식' }],
  ]) {
    assert.equal((await GET(new Request('https://local/results?'+query), { params })).status, 400);
    assert.match(text(await page({ params, searchParams: Promise.resolve(search) })), /확인/);
  }
  assert.equal(calls.length, 2);
});
test('food GET form is explicit and bounded, stages show measured regions separately from restaurant times', async () => {
  const { page } = setup();
  const tree = await page({ params, searchParams: Promise.resolve({ food: '한식' }) });
  const nodes = elements(tree);
  const form = nodes.find(n => n.type === 'form');
  // next/form with a string action always submits as GET via client navigation.
  assert.equal(form.props.action, '/room/demo/results'); assert.equal(form.props.prefetch, false);
  const input = nodes.find(n => n.type === 'input' && n.props.name === 'food');
  assert.equal(input.props.maxLength, 40); assert.equal(input.props.defaultValue, '한식');
  assert.match(text(tree), /1단계.*지역/); assert.match(text(tree), /검증역/);
  assert.match(text(tree), /2단계.*식당/); assert.match(text(tree), /키워드/);
  assert.match(text(tree), /가격.*영업시간.*평점/);
});
