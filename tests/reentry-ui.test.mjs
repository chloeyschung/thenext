import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

test('browser recent history renders untrusted names as text, safe relative links and can clear records', () => {
  let removed;
  const { RecentRooms } = load('../src/components/RecentRooms.tsx', {
    react: { useSyncExternalStore: () => JSON.stringify([{ slug: 'aB234xyz', name: '<img src=x onerror=alert(1)>', visitedAt: 1 }]) },
    'next/link': { default: 'a' },
    '@/lib/meetings/recent': { readRecentRooms: () => [], RECENT_ROOMS_KEY: 'thenext.recent-rooms.v1' },
  }, { window: { localStorage: { removeItem: key => { removed = key; } }, dispatchEvent() {} }, Event: class {} });
  const tree = RecentRooms({ signedIn: true });
  assert.ok(!elements(tree).some(n => n.props.dangerouslySetInnerHTML || n.type === 'img'));
  assert.equal(elements(tree).find(n => n.type === 'a').props.href, '/room/aB234xyz');
  assert.match(text(tree), /계정의 내 모임에는 옮겨지지/);
  elements(tree).find(n => n.type === 'button').props.onClick();
  assert.equal(removed, 'thenext.recent-rooms.v1');
});

test('room reentry shows pending then result availability without computing or prefetching results', async () => {
  for (const count of [1, 2]) {
    const { default: RoomPage } = load('../src/app/room/[slug]/page.tsx', {
      '@/lib/protections/results': { roomStoredResults: async () => ({status: 'cached', candidates: [], options: { kind: 'station' }}) },
      'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw Error('404'); } },
      '@/components/ShareLink': { ShareLink: 'share-link' },
      '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'room', name: '금요일' }), listParticipants: async () => Array.from({ length: count }, (_, i) => ({ id: String(i), name: '합성', transportMode: 'transit' })) },
    });
    const tree = await RoomPage({ params: Promise.resolve({ slug: 'aB234xyz' }) });
    const result = elements(tree).find(n => n.props.href === '/room/aB234xyz/results?kind=station');
    if (count < 2) { assert.equal(result, undefined); assert.match(text(tree), /참여자를 기다리고 있어요/); }
    else { assert.ok(result); assert.equal(result.props.prefetch, false); }
  }
});

test('home meeting history is visible, scopes server reads to current account and separates browser-only history without adoption', async () => {
  for (const user of [null, { id: 'owner' }]) {
    let owner;
    const { MeetingsSection } = load('../src/components/MeetingsSection.tsx', {
      '@/auth': { auth: async () => user ? { user } : null },
      '@/lib/meetings/store': { meetingStore: { list: async id => { owner = id; return [{ slug: 'aB234xyz', name: '<script>alert(1)</script>', participantCount: 1, updatedAt: new Date('2026-11-30T00:00:00Z') }]; } } },
      '@/components/RecentRooms': { RecentRooms: 'recent-rooms' }, 'next/link': { default: 'a' },
    });
    const tree = await MeetingsSection();
    assert.equal(owner, user?.id); assert.equal(tree.props['aria-label'], user ? '내 모임' : '최근 모임');
    const recent = elements(tree).find(n => n.type === 'recent-rooms');
    if (user) assert.equal(recent, undefined, 'signed-in views must not mount browser history');
    else { assert.ok(recent); assert.equal(recent.props.signedIn, false); }
    if (user) {
      const link = elements(tree).find(n => n.props.href === '/room/aB234xyz');
      assert.ok(link); assert.equal(link.props.prefetch, false); assert.match(text(tree), /참여자 기다리는 중/);
      assert.ok(!elements(tree).some(n => n.props.dangerouslySetInnerHTML));
    }
  }
});

test('signed-in empty or unavailable account never falls back to browser history', async () => {
  for (const unavailable of [false, true]) {
    const { MeetingsSection } = load('../src/components/MeetingsSection.tsx', {
      '@/auth': { auth: async () => ({ user: { id: 'owner' } }) },
      '@/lib/meetings/store': { meetingStore: { list: async () => { if (unavailable) throw Error('offline'); return []; } } },
      '@/components/RecentRooms': { RecentRooms: 'recent-rooms' }, 'next/link': { default: 'a' },
    });
    const tree = await MeetingsSection();
    assert.equal(elements(tree).find(n => n.type === 'recent-rooms'), undefined);
    assert.match(text(tree), unavailable ? /불러오지 못했어요/ : /로그인한 상태에서/);
  }
});

test('successful pending submission saves the actual room before leaving and offers explicit room and share links', async () => {
  const states = []; let cursor = 0; let remembered;
  const { JoinForm } = load('../src/components/JoinForm.tsx', {
    react: { useRef: () => ({ current: false }), useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], v => { states[i] = v; }]; } },
    'next/navigation': { useRouter: () => ({ push() {} }) }, 'next/link': { default: 'a' },
    '@/components/AddressSearchInput': { AddressSearchInput: 'address-search' },
    '@/components/TransportModeToggle': { TransportModeToggle: 'transport-toggle' },
    '@/components/ShareLink': { ShareLink: 'share-link' },
    '@/lib/meetings/recent': { rememberRoom: room => { remembered = room; return true; } },
  }, { fetch: async () => Response.json({ id: 'participant', roomName: '금요일', savedToAccount: false }) });
  const render = () => { cursor = 0; return JoinForm({ slug: 'aB234xyz' }); };
  let tree = render();
  elements(tree).find(n => n.props.type === 'text').props.onChange({ target: { value: '검증' } });
  elements(tree).find(n => n.type === 'address-search').props.onChange({ label: '합성', lat: 37.5, lng: 127 });
  tree = render(); await tree.props.onSubmit({ preventDefault() {} });
  assert.equal(remembered?.slug, 'aB234xyz'); assert.equal(remembered?.name, '금요일');
  tree = render(); assert.match(text(tree), /제출했어요/);
  assert.ok(elements(tree).some(n => n.props.href === '/room/aB234xyz' && text(n) === '모임으로 가기'));
  assert.ok(elements(tree).some(n => n.type === 'share-link'));
});
