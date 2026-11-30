import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';
import NextAuth from 'next-auth';
import { NextRequest } from 'next/server.js';
import { buildAuthConfig } from '../src/lib/auth/config.ts';

test('profile writes require a real session, same-origin JSON, valid trimmed nickname and never accept an owner from input', async () => {
  const adapter = { ...Object.fromEntries(['createUser', 'getUser', 'getUserByEmail', 'getUserByAccount', 'updateUser', 'linkAccount', 'createSession', 'updateSession', 'deleteSession'].map(name => [name, async () => { throw Error(`Unexpected ${name}`); }])), getSessionAndUser: async token => token === 'offline-alice' ? { session: { sessionToken: token, userId: 'alice', expires: new Date(Date.now() + 30 * 86400000) }, user: { id: 'alice', name: '기존' } } : null };
  const auth = NextAuth(buildAuthConfig({ AUTH_SECRET: 'offline-profile-session-secret-at-least-32' }, adapter));
  const calls = [];
  const { PATCH, GET } = load('../src/app/api/account/profile/route.ts', { '@/auth': auth, '@/lib/profile/store': { profileStore: { updateName: async (id, name) => { calls.push({ id, name }); return { name }; }, get: async id => ({ name: id, providers: ['kakao'] }) } } });
  const request = (body, token = 'offline-alice', origin = 'http://localhost:3000', method = 'PATCH') => new NextRequest('http://localhost:3000/api/account/profile?userId=bob', { method, headers: { host: 'localhost:3000', 'x-forwarded-proto': 'http', origin, 'content-type': 'application/json', cookie: `authjs.session-token=${token}` }, ...(method === 'PATCH' ? { body: JSON.stringify(body) } : {}) });
  for (const token of ['', 'forged']) assert.equal((await PATCH(request({ name: '변경' }, token), {})).status, 401);
  assert.equal((await PATCH(request({ name: '변경' }, undefined, 'https://evil.example'), {})).status, 403);
  for (const name of ['', '   ', 'x'.repeat(31), 'a\nb']) assert.equal((await PATCH(request({ name }), {})).status, 400);
  assert.equal((await PATCH(request({ name: '변경', userId: 'bob' }), {})).status, 400);
  assert.equal(calls.length, 0);
  const result = await PATCH(request({ name: '  새 닉네임  ' }), {});
  assert.equal(result.status, 200); assert.match(result.headers.get('cache-control'), /private, no-store/);
  assert.equal((await result.json()).profile.name, '새 닉네임'); assert.equal(calls[0].id, 'alice'); assert.equal(calls[0].name, '새 닉네임');
  assert.equal((await GET(request(undefined, 'forged', undefined, 'GET'), {})).status, 401);
  assert.equal((await (await GET(request(undefined, undefined, undefined, 'GET'), {})).json()).profile.name, 'alice');
});

test('my page is a profile hub with nested private places and logout, without duplicate meeting shortcuts or fabricated personal fields', async () => {
  const { default: Account } = load('../src/app/account/page.tsx', {
    'next/link': { default: 'a' }, 'next/navigation': { redirect(path) { throw Error(path); } },
    '@/auth': { auth: async () => ({ user: { id: 'alice' } }), signOut() {} },
    '@/lib/profile/store': { profileStore: { get: async id => { assert.equal(id, 'alice'); return { name: '실제 닉네임', providers: ['kakao'] }; } } },
    '@/components/ProfileEditor': { ProfileEditor: 'profile-editor' },
  });
  const tree = await Account();
  assert.match(text(tree), /마이페이지/); assert.match(text(tree), /카카오/); assert.match(text(tree), /로그아웃/);
  assert.ok(elements(tree).some(n => n.props.href === '/account/places' && /내 장소/.test(text(n))));
  assert.ok(!elements(tree).some(n => n.props.href === '/#create-meeting'));
  assert.ok(!elements(tree).some(n => n.props.href === '/meetings'));
  assert.doesNotMatch(text(tree), /내 모임 보기|모임 만들기/);
  assert.equal(elements(tree).find(n => n.type === 'profile-editor').props.initialName, '실제 닉네임');
  assert.doesNotMatch(text(tree), /이메일|생년월일|전화번호/);
});

test('mobile tabs expose home, meetings and my page with correct nested active state', () => {
  const { BottomNav } = load('../src/components/BottomNav.tsx', { 'next/link': { default: 'a' }, 'next/navigation': { usePathname: () => '/account/places' } });
  const links = elements(BottomNav()).filter(n => n.type === 'a');
  assert.deepEqual(links.map(n => n.props.href), ['/', '/meetings', '/account']);
  assert.equal(links[2].props['aria-current'], 'page'); assert.equal(text(links[2]), '마이페이지');
});

test('nickname form saves, reflects the server name and refreshes server-rendered account data', async () => {
  const states = []; let cursor = 0; let refreshed = false; let sent;
  const { ProfileEditor } = load('../src/components/ProfileEditor.tsx', {
    react: { useState(initial) { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = value; }]; } },
    'next/navigation': { useRouter: () => ({ refresh() { refreshed = true; } }) },
  }, { fetch: async (url, options) => { sent = { url, ...options }; return Response.json({ profile: { name: '새 이름' } }); } });
  const render = () => { cursor = 0; return ProfileEditor({ initialName: '이전 이름' }); };
  let tree = render(); elements(tree).find(n => n.type === 'input').props.onChange({ target: { value: ' 새 이름 ' } });
  tree = render(); await elements(tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.equal(sent.url, '/api/account/profile'); assert.equal(sent.method, 'PATCH'); assert.equal(JSON.parse(sent.body).name, '새 이름');
  assert.equal(refreshed, true); tree = render(); assert.match(text(tree), /저장했어요/); assert.equal(elements(tree).find(n => n.type === 'input').props.value, '새 이름');
});
