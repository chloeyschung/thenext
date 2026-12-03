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
    '@/lib/protections/results': {
      storedResults: async () => { calls.push('regions'); return { status: 'cached', candidates: [] }; },
      storedRestaurants: async (_r, _p, o) => { calls.push(o); return { status: 'unknown-region', restaurants: [] }; },
    },
    '@/components/KakaoMap': { KakaoMap: 'map' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } },
    'next/server': { NextResponse },
  };
  return { calls, page: load('../src/app/room/[slug]/results/page.tsx', deps).default, GET: load('../src/app/api/rooms/[slug]/results/route.ts', deps).GET };
}

test('API and page share one parser: legacy kind links open the region list, invalid region/food never look up', async () => {
  const { GET, page, calls } = entrypoints();
  for (const kind of [undefined, 'restaurant', 'station', 'cafe']) {
    const response = await GET(new Request(`https://local/results${kind ? '?kind=' + kind : ''}`), { params });
    assert.equal(response.status, 200);
    await page({ params, searchParams: Promise.resolve(kind ? { kind } : {}) });
  }
  assert.deepEqual(calls, Array(8).fill('regions'));
  for (const [query, search] of [['region=kakao:1', { region: 'kakao:1' }], ['region=area:0:0&region=area:1:0', { region: ['area:0:0', 'area:1:0'] }],
    ['region=area:0:0&food=' + 'a'.repeat(41), { region: 'area:0:0', food: 'a'.repeat(41) }], ['region=area:0:0&food=%0A', { region: 'area:0:0', food: '\n' }]]) {
    assert.equal((await GET(new Request('https://local/results?' + query), { params })).status, 400, query);
    assert.match(text(await page({ params, searchParams: Promise.resolve(search) })), /확인해 주세요/);
  }
  assert.equal(calls.length, 8);
});

test('results drop the old station/restaurant tab split and keep an honest collapsed explanation', async () => {
  const { page } = entrypoints();
  const tree = await page({ params, searchParams: Promise.resolve({}) });
  assert.equal(elements(tree).filter(n => n.type === 'a' && /kind=/.test(n.props.href)).length, 0);
  assert.doesNotMatch(text(tree), /식당 추천|역 주변/);
  assert.match(text(tree), /맛이나 평점 순위가 아니/);
  assert.match(text(tree), /버스로만 닿는 곳도/);
});

test('restaurant list shows only real metadata and revalidates Kakao detail URLs at the render boundary', () => {
  const { RestaurantList } = load('../src/components/RestaurantList.tsx', { '@/lib/kakao/place-url': placeUrl });
  const place = { id: 'kakao:1', name: '온 식당 서울 지점', source: 'restaurant', category: '한식', address: '서울 지번', roadAddress: '서울 도로', phone: '02-123', placeUrl: 'https://place.map.kakao.com/1', distanceMeters: 47 };
  const tree = RestaurantList({ restaurants: [place] });
  for (const value of ['온 식당 서울 지점', '한식', '서울 도로', '02-123', '지역 중심에서 약 50m']) assert.ok(text(tree).includes(value), value);
  const link = elements(tree).find(n => n.type === 'a' && n.props.target === '_blank');
  assert.equal(link.props.href, place.placeUrl); assert.match(link.props.rel, /noopener/);
  assert.equal(elements(tree).find(n => n.type === 'a' && n.props.href.startsWith('tel:')).props.href, 'tel:02123');
  const unsafe = RestaurantList({ restaurants: [{ ...place, placeUrl: 'javascript:alert(1)', roadAddress: undefined }] });
  assert.equal(elements(unsafe).filter(n => n.type === 'a' && n.props.target === '_blank').length, 0);
  assert.match(text(unsafe), /서울 지번/);
  const absent = text(RestaurantList({ restaurants: [{ id: 'x', name: '이름', source: 'restaurant' }] }));
  assert.doesNotMatch(absent, /undefined|null|평점|영업|가격|지역 중심/);
  // Phone is only shown for restaurant sources.
  assert.doesNotMatch(text(RestaurantList({ restaurants: [{ ...place, source: 'station' }] })), /02-123/);
});

test('room result navigation never prefetches calculations', async () => {
  const { default: RoomPage } = load('../src/components/PlanDetail.tsx', {
    '@/lib/protections/results': { storedResults: async () => ({ status: 'cached', candidates: [] }) },
    '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r' }), listParticipants: async () => [{ id: 'a' }, { id: 'b' }] },
    '@/components/ShareLink': { ShareLink: 'share' },
    'next/link': { default: 'a' }, 'next/navigation': { notFound: () => { throw Error('404'); } },
  });
  const tree = await RoomPage({ params });
  const links = elements(tree).filter(n => n.type === 'a' && n.props.href.includes('/results'));
  assert.ok(links.length > 0);
  for (const link of links) assert.equal(link.props.prefetch, false);
});

test('map draws participants, numbered regions and selected-region restaurants with escaped names', () => {
  const points = []; const overlays = [];
  const maps = {
    Map: class { setBounds() {} }, LatLng: class { constructor(lat, lng) { points.push([lat, lng]); } },
    LatLngBounds: class { extend() {} },
    Marker: class { setMap() {} }, CustomOverlay: class { constructor(o) { overlays.push(o.content); } setMap() {} },
  };
  const { KakaoMap } = load('../src/components/KakaoMap.tsx', {
    react: { useRef: () => ({ current: {} }), useState: value => [typeof value === 'function' ? value() : value, () => {}], useEffect: fn => fn() },
  }, { window: { kakao: { maps } }, process: { env: { NEXT_PUBLIC_KAKAO_JS_KEY: 'offline' } } });
  KakaoMap({ participants: [{ name: '<person>', lat: 37, lng: 127 }],
    regions: [{ id: 'area:0:0', name: '<b>동</b> 일대', lat: 37.5, lng: 127.1 }, { id: 'station:2', name: '역', lat: 37.6, lng: 127.2 }],
    restaurants: [{ id: 'kakao:1', name: '<img src=x onerror="alert(1)"> & 식당', lat: 37.54321, lng: 127.12345 }], selectedRegionId: 'area:0:0' });
  assert.deepEqual(points.slice(1), [[37, 127], [37.5, 127.1], [37.6, 127.2], [37.54321, 127.12345]]);
  assert.equal(overlays.length, 4);
  assert.match(overlays[1], /#2563eb/); assert.match(overlays[1], /<span>1<\/span>/); assert.match(overlays[1], /&lt;b&gt;/);
  assert.match(overlays[3], /&lt;img/); assert.match(overlays[3], /&quot;/); assert.match(overlays[3], /&amp;/);
  for (const o of overlays) assert.doesNotMatch(o, /<img|<b>/);
});
