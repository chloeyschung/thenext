import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

const link = { default: 'a' };
test('header explicitly offers home and meeting creation to guests and signed-in accounts', async () => {
  for (const user of [null, { id: 'owner' }]) {
    const { SiteHeader } = load('../src/components/SiteHeader.tsx', { 'next/link': link, '@/auth': { auth: async () => user ? { user } : null, signOut() {} } });
    const tree = await SiteHeader();
    assert.ok(elements(tree).some(n => n.props.href === '/#create-meeting' && text(n) === '모임 만들기'));
    assert.ok(elements(tree).some(n => n.props.href === '/' && n.props['aria-label'] === '홈'));
  }
});

test('meetings screen offers a direct visible create link while my page stays account-only', async () => {
  const account = load('../src/app/account/page.tsx', {
    'next/link': link, 'next/navigation': { redirect(path) { throw Error(path); } },
    '@/auth': { auth: async () => ({ user: { id: 'owner' } }) },
    '@/lib/profile/store': { profileStore: { get: async () => ({ name: '검증', providers: ['kakao'] }) } },
    '@/components/ProfileEditor': { ProfileEditor: 'profile-editor' },
  });
  const meetings = load('../src/app/meetings/page.tsx', { 'next/link': link, '@/components/MeetingsSection': { MeetingsSection: 'meetings' } });
  const meetingsTree = await meetings.default();
  assert.ok(elements(meetingsTree).some(n => n.props.href === '/#create-meeting' && text(n) === '모임 만들기'));
  const accountTree = await account.default();
  assert.ok(!elements(accountTree).some(n => n.props.href === '/#create-meeting' || n.props.href === '/meetings'));
});

test('create form has the linked target and preserves guest history and account room navigation', async () => {
  for (const savedToAccount of [false, true]) {
    let pushed; let remembered; let sent;
    const { CreateRoomForm } = load('../src/components/CreateRoomForm.tsx', {
      react: { useState: initial => [initial, () => {}] },
      'next/navigation': { useRouter: () => ({ push(path) { pushed = path; } }) },
      '@/lib/meetings/recent': { rememberRoom(room) { remembered = room; } },
    }, { fetch: async (url, options) => { sent = { url, method: options.method, body: JSON.parse(options.body) }; return Response.json({ slug: 'aB234xyz', name: null, savedToAccount }); } });
    const tree = CreateRoomForm();
    assert.ok(elements(tree).some(n => n.props.id === 'create-meeting'));
    await elements(tree).find(n => n.type === 'button').props.onClick();
    assert.equal(sent.url, '/api/rooms'); assert.equal(sent.method, 'POST'); assert.equal(sent.body.name, null);
    assert.equal(pushed, '/room/aB234xyz'); assert.equal(Boolean(remembered), !savedToAccount);
  }
});

test('signin defaults home and respects safe original destinations even when already signed in', async () => {
  for (const signedIn of [false, true]) {
    for (const [callbackUrl, expected] of [[undefined, '/'], ['/room/aB234xyz/join', '/room/aB234xyz/join'], ['/account', '/account'], ['//evil.example', '/'], ['/\\evil.example', '/'], ['https://evil.example', '/'], ['/\n/evil.example', '/']]) {
      let destination;
      const page = load('../src/app/signin/page.tsx', {
        'next/link': link, 'next/navigation': { redirect(path) { destination = path; throw Error('redirect'); } },
        '@/auth': { auth: async () => signedIn ? { user: { id: 'owner' } } : null, signIn: async (_provider, options) => { destination = options.redirectTo; } },
        '@/lib/auth/config': { kakaoAvailable: () => true },
      });
      if (signedIn) await assert.rejects(page.default({ searchParams: Promise.resolve({ callbackUrl }) }), /redirect/);
      else { const tree = await page.default({ searchParams: Promise.resolve({ callbackUrl }) }); await elements(tree).find(n => n.type === 'form').props.action(); }
      assert.equal(destination, expected);
    }
  }
});
