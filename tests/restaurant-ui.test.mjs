import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';
import * as options from '../src/lib/midpoint/options.ts';
import * as placeUrl from '../src/lib/kakao/place-url.ts';
import { NextResponse } from 'next/server.js';

const params = Promise.resolve({ slug: 'demo' });
function entrypoints() {
  const calls = [];
  const deps = {
    '@/lib/midpoint/options': options,
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/lib/protections/results': { storedResults: async (_r, _p, o) => { calls.push(o); return { status: 'cached', candidates: [] }; } },
    '@/components/CandidateCard': { CandidateCard: 'card' }, '@/components/KakaoMap': { KakaoMap: 'map' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } },
    'next/server': { NextResponse },
  };
  return { calls, page: load('../src/app/room/[slug]/results/page.tsx', deps).default, GET: load('../src/app/api/rooms/[slug]/results/route.ts', deps).GET };
}

test('API and page pass identical normalized kind; invalid and repeated values cannot calculate', async () => {
  const { GET, page, calls } = entrypoints();
  for (const kind of [undefined, 'restaurant', 'station']) {
    const response = await GET(new Request(`https://local/results${kind ? '?kind=' + kind : ''}`), { params });
    assert.equal(response.status, 200);
    await page({ params, searchParams: Promise.resolve(kind ? { kind } : {}) });
    assert.deepEqual(calls.slice(-2).map(o => o.kind), [kind ?? 'restaurant', kind ?? 'restaurant']);
    assert.equal((await response.json()).kind, kind ?? 'restaurant');
  }
  const before = calls.length;
  for (const kind of ['', 'cafe', 'Restaurant', 'restaurant&kind=station']) {
    assert.equal((await GET(new Request('https://local/results?kind=' + kind), { params })).status, 400);
    const value = kind.includes('&') ? ['restaurant', 'station'] : kind;
    assert.match(text(await page({ params, searchParams: Promise.resolve({ kind: value }) })), /추천 종류/);
  }
  assert.equal(calls.length, before);
});

test('results expose explicit non-prefetched modes, honest shortlist explanation and clear no-restaurants state', async () => {
  const { page } = entrypoints();
  const tree = await page({ params, searchParams: Promise.resolve({}) });
  const nodes = elements(tree);
  const links = nodes.filter(n => n.type === 'a' && n.props.href.includes('/results'));
  assert.equal(links.length, 2);
  assert.deepEqual(links.map(n => text(n)), ['식당 추천', '역 주변']);
  for (const link of links) assert.equal(link.props.prefetch, false);
  assert.match(text(tree), /식당을 찾지 못했어요/);
  assert.match(text(tree), /맛.*평점.*순위가 아니/);
  assert.match(text(tree), /취향.*반영하지 않/);
  assert.match(text(tree), /주변.*최대 5/);
});

test('restaurant cards show only real metadata and revalidate Kakao detail URLs at render boundary', () => {
  const { CandidateCard } = load('../src/components/CandidateCard.tsx', { '@/lib/kakao/place-url': placeUrl });
  const candidate = { id: 'kakao:1', name: '온 식당 서울 지점', source: 'restaurant', category: '한식', address: '서울 지번', roadAddress: '서울 도로', phone: '02-123', placeUrl: 'https://place.map.kakao.com/1', etas: [], maxMinutes: 20 };
  const tree = CandidateCard({ rank: 1, candidate });
  for (const value of ['온 식당 서울 지점', '한식', '서울 도로', '02-123']) assert.ok(text(tree).includes(value));
  const link = elements(tree).find(n => n.type === 'a');
  assert.equal(link.props.href, candidate.placeUrl); assert.match(link.props.rel, /noopener/);
  const unsafe = CandidateCard({ rank: 1, candidate: { ...candidate, placeUrl: 'javascript:alert(1)', roadAddress: undefined } });
  assert.equal(elements(unsafe).filter(n => n.type === 'a').length, 0);
  assert.match(text(unsafe), /서울 지번/);
  const absent = text(CandidateCard({ rank: 1, candidate: { id: 'x', name: '이름', source: 'restaurant', etas: [], maxMinutes: 10 } }));
  assert.doesNotMatch(absent, /undefined|null|평점|영업|가격/);
});

test('room result navigation never prefetches calculations', async () => {
  const { default: RoomPage } = load('../src/components/PlanDetail.tsx', {
    '@/lib/protections/results': { roomStoredResults: async () => ({status: 'cached', candidates: [], options: { kind: 'restaurant' }}) },
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/components/ShareLink': { ShareLink: 'share' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } },
  });
  const tree = await RoomPage({ params });
  const links = elements(tree).filter(n => n.type === 'a' && n.props.href.includes('/results'));
  assert.ok(links.length > 0);
  for (const link of links) assert.equal(link.props.prefetch, false);
});

test('map uses restaurant coordinates and escapes provider names in overlays', () => {
  const points = []; const overlays = [];
  const maps = {
    Map: class { setBounds() {} }, LatLng: class { constructor(lat, lng) { points.push([lat, lng]); } },
    LatLngBounds: class { extend() {} },
    Marker: class { setMap() {} }, CustomOverlay: class { constructor(o) { overlays.push(o.content); } setMap() {} },
  };
  const { KakaoMap } = load('../src/components/KakaoMap.tsx', {
    react: { useRef: () => ({ current: {} }), useState: value => [typeof value === 'function' ? value() : value, () => {}], useEffect: fn => fn() },
  }, { window: { kakao: { maps } }, process: { env: { NEXT_PUBLIC_KAKAO_JS_KEY: 'offline' } } });
  KakaoMap({ participants: [{ name: '<person>', lat: 37, lng: 127 }], candidates: [{ id: 'kakao:1', name: '<img src=x onerror="alert(1)"> & 식당', lat: 37.54321, lng: 127.12345 }] });
  assert.deepEqual(points[2], [37.54321, 127.12345]);
  assert.match(overlays[1], /&lt;img/); assert.match(overlays[1], /&quot;/); assert.match(overlays[1], /&amp;/);
  assert.doesNotMatch(overlays[1], /<img/);
});
