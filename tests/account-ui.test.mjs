import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

test('nested places page redirects anonymous visitors and loads only current account places', async () => {
  let owner;
  const deps = { '@/auth': { auth: async () => null }, 'next/navigation': { redirect: path => { throw Error(path); } },
    '@/lib/saved-places/store': { savedPlaceStore: { list: async id => { owner = id; return []; } } }, '@/components/SavedPlacesManager': { SavedPlacesManager: 'saved-manager' } };
  deps['next/link'] = { default: 'a' };
  await assert.rejects(load('../src/app/account/places/page.tsx', deps).default(), /signin\?callbackUrl=\/account\/places/);
  assert.equal(owner, undefined);
  deps['@/auth'].auth = async () => ({ user: { id: 'owner', name: '검증' } });
  const tree = await load('../src/app/account/places/page.tsx', deps).default();
  assert.equal(owner, 'owner'); assert.match(text(tree), /내 장소/);
});

test('header shows account and signout only for real sessions and unavailable sign-in is disabled', async () => {
  for (const user of [null, { id: 'owner', name: '검증' }]) {
    const { SiteHeader } = load('../src/components/SiteHeader.tsx', { '@/auth': { auth: async () => user ? { user } : null, signOut() {} }, 'next/link': { default: 'a' } });
    const tree = await SiteHeader();
    assert.equal(/로그아웃/.test(text(tree)), Boolean(user));
    assert.ok(elements(tree).some(n => n.props.href === (user ? '/account' : '/signin')));
  }
  const page = load('../src/app/signin/page.tsx', { 'next/link': { default: 'a' }, '@/auth': { auth: async () => null, signIn() {} }, '@/lib/auth/config': { kakaoAvailable: () => false }, 'next/navigation': { redirect() {} } });
  const tree = await page.default({ searchParams: Promise.resolve({}) });
  assert.equal(elements(tree).find(n => n.type === 'button').props.disabled, true);
});

test('join page only fetches private places for authenticated owner and anonymous joining stays available', async () => {
  for (const user of [null, { id: 'owner' }]) {
    let fetched = 0;
    const page = load('../src/app/room/[slug]/join/page.tsx', {
      'next/link': { default: 'a' },
      'next/navigation': { notFound() { throw Error('404'); } }, '@/auth': { auth: async () => user ? { user } : null },
      '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'room', name: '검증' }) },
      '@/lib/saved-places/store': { savedPlaceStore: { list: async id => { assert.equal(id, 'owner'); fetched++; return [{ id: 'private' }]; } } },
      '@/components/JoinForm': { JoinForm: 'join-form' },
    });
    const tree = await page.default({ params: Promise.resolve({ slug: 'test' }) });
    const form = elements(tree).find(n => n.type === 'join-form');
    assert.equal(fetched, user ? 1 : 0); assert.equal(form.props.savedPlaces.length, user ? 1 : 0);
  }
});

test('join selects private saved places independently for departure and home without changing mode defaults', async () => {
  const states = []; let cursor = 0; let sent;
  const places = [{ id: 'h', kind: 'home', label: '집', addressLabel: '집 주소', lat: 37.5, lng: 127, detail: '' }, { id: 'w', kind: 'work', label: '회사', addressLabel: '회사 주소', lat: 37.6, lng: 127.1, detail: '' }];
  const { JoinForm } = load('../src/components/JoinForm.tsx', {
    react: { useRef: () => ({ current: false }), useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = v; }]; } },
    'next/navigation': { useRouter: () => ({ push() {} }) },
    'next/link': { default: 'a' }, '@/components/ShareLink': { ShareLink: 'share' },
    '@/lib/meetings/recent': { rememberRoom: () => true },
    '@/components/AddressSearchInput': { AddressSearchInput: 'address-search' },
    '@/components/TransportModeToggle': { TransportModeToggle: 'transport-toggle' },
  }, { fetch: async (_url, options) => { sent = JSON.parse(options.body); return { ok: true }; } });
  const render = savedPlaces => { cursor = 0; return JoinForm({ slug: 'test', savedPlaces, signedInSelf: true }); };
  let tree = render(places);
  assert.equal(elements(tree).filter(n => n.type === 'select').length, 1);
  elements(tree).find(n => n.props.type === 'text').props.onChange({ target: { value: '검증' } });
  elements(tree).find(n => n.type === 'select').props.onChange({ target: { value: 'w' } });
  elements(tree).find(n => n.props.type === 'checkbox').props.onChange({ target: { checked: false } });
  tree = render(places);
  elements(tree).filter(n => n.type === 'select')[1].props.onChange({ target: { value: 'h' } });
  tree = render(places);
  await tree.props.onSubmit({ preventDefault() {} });
  assert.equal(sent.addressLabel, '회사 주소'); assert.equal(sent.homeAddressLabel, '집 주소');
  assert.equal(sent.transportMode, 'transit'); assert.equal(sent.returnTransportMode, 'transit');
  assert.equal(elements(render([])).filter(n => n.type === 'select').length, 0);
});

test('saved places screen creates, edits, and deletes through authenticated API and shows errors', async () => {
  const states = []; let cursor = 0; const calls = [];
  const { SavedPlacesManager } = load('../src/components/SavedPlacesManager.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; } },
    '@/components/AddressSearchInput': { AddressSearchInput: 'address-search' },
  }, { fetch: async (url, options) => { calls.push({ url, ...options }); return Response.json(options.method === 'DELETE' ? { deleted: true } : { place: { ...JSON.parse(options.body), id: 'saved-id' } }); } });
  const render = () => { cursor = 0; return SavedPlacesManager({ initialPlaces: [] }); };
  let tree = render();
  elements(tree).find(n => n.type === 'address-search').props.onChange({ label: '합성역', detail: '합성 주소', lat: 37.5, lng: 127 });
  tree = render();
  await elements(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(calls[0].method, 'POST'); assert.equal(JSON.parse(calls[0].body).kind, 'home');
  tree = render(); assert.match(text(tree), /합성역/);
  elements(tree).find(n => n.type === 'button' && text(n) === '수정').props.onClick();
  tree = render();
  elements(tree).find(n => n.props['aria-label'] === '장소 이름').props.onChange({ target: { value: '새 이름' } });
  tree = render(); await elements(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(calls[1].method, 'PATCH'); assert.equal(JSON.parse(calls[1].body).label, '새 이름');
  tree = render();
  await elements(tree).find(n => n.type === 'button' && text(n) === '삭제').props.onClick();
  assert.equal(calls[2].method, 'DELETE'); assert.match(calls[2].url, /saved-id$/);
  tree = render(); assert.doesNotMatch(text(tree), /새 이름/);
});
