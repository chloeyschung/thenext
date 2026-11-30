import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { load, elements, text } from './helpers.mjs';

function nav(pathname) {
  return load('../src/components/BottomNav.tsx', {
    'next/link': { default: 'a' }, 'next/navigation': { usePathname: () => pathname },
  }).BottomNav();
}

test('persistent tabs pair decorative line icons with readable labels and exact nested active state', () => {
  for (const [path, active] of [['/', '/'], ['/meetings', '/meetings'], ['/account', '/account'], ['/account/places', '/account'], ['/accounting', undefined]]) {
    const links = elements(nav(path)).filter(n => n.type === 'a');
    assert.deepEqual(links.map(n => text(n)), ['홈', '내 모임', '마이페이지']);
    assert.equal(links.find(n => n.props['aria-current'] === 'page')?.props.href, active);
    for (const link of links) {
      const icon = elements(link).find(n => n.type === 'svg');
      assert.ok(icon, 'each destination needs an icon');
      assert.equal(icon.props['aria-hidden'], true);
      assert.equal(link.props.prefetch, false);
    }
  }
});

test('invited join is focused and suppresses persistent tabs without hiding room navigation', () => {
  assert.equal(nav('/room/aB234xyz/join'), null);
  assert.equal(nav('/room/aB234xyz/add'), null);
  assert.equal(elements(nav('/room/aB234xyz')).filter(n => n.type === 'a').length, 3);
});

test('shell reserves safe areas, keeps tabs on desktop and hides them while editing on short touch viewports', () => {
  const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /--tabbar-height/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /:has\(input:focus/);
  assert.match(css, /@media \(max-height: 560px\) \{/);
  assert.match(css, /100dvh/);
  assert.match(css, /button\s*\{\s*min-height:\s*44px/);
  assert.doesNotMatch(nav('/').props.className, /sm:hidden/);
});

test('account composition gives the profile an identity and places a distinct settings row', async () => {
  const page = load('../src/app/account/page.tsx', {
    'next/link': { default: 'a' }, 'next/navigation': { redirect() {} },
    '@/auth': { auth: async () => ({ user: { id: 'owner' } }), signOut() {} },
    '@/lib/profile/store': { profileStore: { get: async () => ({ name: '수영', providers: ['kakao'] }) } },
    '@/components/ProfileEditor': { ProfileEditor: 'profile-editor' },
  });
  const tree = await page.default();
  assert.ok(elements(tree).some(n => n.props.className === 'profile-avatar' && n.props['aria-hidden'] === true));
  assert.ok(elements(tree).some(n => n.type === 'h2' && text(n) === '수영'));
  assert.match(elements(tree).find(n => n.props.href === '/account/places').props.className, /settings-row/);
});
