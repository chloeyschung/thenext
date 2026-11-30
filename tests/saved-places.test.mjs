import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import NextAuth from 'next-auth';
import { NextRequest } from 'next/server.js';
import { buildAuthConfig } from '../src/lib/auth/config.ts';
import { load } from './helpers.mjs';

export function authFixture(adapterOverrides = {}) {
  const users = new Map(['alice', 'bob'].map(id => [id, { id, name: id, email: null, emailVerified: null, image: null }]));
  const tokens = new Map(['alice', 'bob'].map(id => [randomUUID(), { userId: id, expires: new Date(Date.now() + 86400000) }]));
  const adapter = {
    ...Object.fromEntries(['createUser', 'getUser', 'getUserByEmail', 'getUserByAccount', 'updateUser', 'linkAccount', 'createSession', 'updateSession'].map(name => [name, async () => { throw Error(`Unexpected fixture call: ${name}`); }])),
    async getSessionAndUser(token) { const session = tokens.get(token); return session ? { session: { ...session, sessionToken: token }, user: users.get(session.userId) } : null; },
    async updateSession(input) { Object.assign(tokens.get(input.sessionToken), input); return tokens.get(input.sessionToken); },
    async deleteSession(token) { tokens.delete(token); },
    ...adapterOverrides,
  };
  const env = { AUTH_SECRET: 'offline-only-32-character-session-secret', POSTGRES_URL: 'offline', AUTH_KAKAO_ID: 'offline', AUTH_KAKAO_SECRET: 'offline' };
  const config = buildAuthConfig(env, adapter);
  const auth = NextAuth(config);
  return { ...auth, config, tokens, cookie(id) { const token = [...tokens].find(([, session]) => session.userId === id)?.[0]; return token ? `authjs.session-token=${token}` : ''; } };
}
export const place = { kind: 'home', label: '집', addressLabel: '검증역', detail: '합성 주소', lat: 37.5, lng: 127 };
export function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async list(userId) { return [...rows.values()].filter(r => r.userId === userId); },
    async create(userId, input) { const row = { ...input, id: randomUUID(), userId }; rows.set(row.id, row); return row; },
    async update(userId, id, input) { const row = rows.get(id); if (row?.userId !== userId) return null; Object.assign(row, input); return row; },
    async remove(userId, id) { if (rows.get(id)?.userId !== userId) return false; return rows.delete(id); },
  };
}
export function routes(fixture, store) {
  const deps = { '@/auth': fixture, '@/lib/saved-places/store': { savedPlaceStore: store } };
  return load('../src/app/api/account/places/route.ts', deps);
}
export function request(fixture, user, method = 'GET', body, id) {
  return new NextRequest(`http://localhost:3000/api/account/places${id ? '/' + id : ''}`, {
    method, headers: { 'x-forwarded-proto': 'http', host: 'localhost:3000', cookie: fixture.cookie(user), origin: 'http://localhost:3000', 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test('offline OAuth callback persists separate provider identity and creates a revocable real library session', async (t) => {
  let savedUser; let savedAccount; let createdSession;
  const fixture = authFixture({
    getUserByAccount: async () => savedAccount ? savedUser : null,
    getUserByEmail: async () => null,
    createUser: async input => (savedUser = { ...input, id: randomUUID() }),
    linkAccount: async input => { savedAccount = input; },
    createSession: async input => { createdSession = input; return input; },
  });
  const base = 'https://thenext.example';
  const csrf = await fixture.handlers.GET(new NextRequest(`${base}/api/auth/csrf`));
  const { csrfToken } = await csrf.json();
  let cookies = csrf.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const start = await fixture.handlers.POST(new NextRequest(`${base}/api/auth/signin/kakao`, { method: 'POST', headers: { cookie: cookies, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrfToken }) }));
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  cookies += '; ' + start.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const external = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    external.push(new URL(url).hostname);
    if (new URL(url).hostname === 'kauth.kakao.com') {
      assert.equal(new URLSearchParams(options.body).get('client_secret'), 'offline');
      return Response.json({ access_token: 'offline-access-token', token_type: 'bearer', expires_in: 3600 });
    }
    assert.equal(new URL(url).hostname, 'kapi.kakao.com');
    return Response.json({ id: 123456, kakao_account: { profile: { nickname: '합성 계정' }, email: 'synthetic@example.test' } });
  });
  const response = await fixture.handlers.GET(new NextRequest(`${base}/api/auth/callback/kakao?code=offline&state=${encodeURIComponent(state)}`, { headers: { cookie: cookies } }));
  assert.doesNotMatch(response.headers.get('location'), /error=/);
  assert.deepEqual(external, ['kauth.kakao.com', 'kapi.kakao.com']);
  assert.equal(savedAccount.provider, 'kakao'); assert.equal(savedAccount.providerAccountId, '123456');
  assert.equal(savedAccount.userId, savedUser.id); assert.equal(createdSession.userId, savedUser.id);
  const cookie = response.headers.getSetCookie().find(c => c.startsWith('__Secure-authjs.session-token='));
  assert.ok(cookie); assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/);
});

test('Auth.js creates state/CSRF secure cookies, rejects missing state, expires and revokes database sessions', async (t) => {
  const fixture = authFixture();
  const authErrors = []; t.mock.method(console, 'error', (...parts) => authErrors.push(parts));
  const base = 'https://thenext.example';
  const csrf = await fixture.handlers.GET(new NextRequest(`${base}/api/auth/csrf`));
  const { csrfToken } = await csrf.json();
  const cookies = csrf.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const start = await fixture.handlers.POST(new NextRequest(`${base}/api/auth/signin/kakao`, { method: 'POST', headers: { cookie: cookies, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrfToken, callbackUrl: `${base}/account` }) }));
  const target = new URL(start.headers.get('location'));
  assert.equal(target.hostname, 'kauth.kakao.com');
  assert.equal(target.searchParams.get('redirect_uri'), `${base}/api/auth/callback/kakao`);
  assert.ok(target.searchParams.get('state'));
  const stateCookie = start.headers.getSetCookie().find(c => c.startsWith('__Secure-authjs.state='));
  assert.match(stateCookie, /HttpOnly/); assert.match(stateCookie, /Secure/); assert.match(stateCookie, /SameSite=Lax/);
  let external = 0; t.mock.method(globalThis, 'fetch', async () => { external++; throw Error('Network forbidden in offline auth test'); });
  const badCallback = await fixture.handlers.GET(new NextRequest(`${base}/api/auth/callback/kakao?code=offline`));
  assert.match(badCallback.headers.get('location'), /error=/); assert.equal(external, 0);
  assert.deepEqual(authErrors.map(([tag, value]) => [tag, JSON.parse(value)]), [['[auth]', { type: 'InvalidCheck', locations: [] }]]);
  const raw = fixture.cookie('alice').split('=')[1];
  const signout = await fixture.handlers.POST(new NextRequest(`${base}/api/auth/signout`, { method: 'POST', headers: { cookie: `${cookies}; __Secure-authjs.session-token=${raw}`, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ csrfToken }) }));
  assert.equal(signout.status, 302); assert.equal(fixture.tokens.has(raw), false);
  const bobToken = fixture.cookie('bob').split('=')[1]; fixture.tokens.get(bobToken).expires = new Date(0);
  const { GET } = routes(fixture, memoryStore());
  assert.equal((await GET(request(fixture, 'bob'), {})).status, 401);
  assert.equal(fixture.tokens.has(bobToken), false);
});

test('update and delete require owner session, hide foreign IDs, reject invalid and cross-origin edits', async () => {
  const fixture = authFixture(); const store = memoryStore();
  const item = load('../src/app/api/account/places/[id]/route.ts', { '@/auth': fixture, '@/lib/saved-places/store': { savedPlaceStore: store } });
  const row = await store.create('alice', place); const context = { params: Promise.resolve({ id: row.id }) };
  for (const method of ['PATCH', 'DELETE']) {
    const handler = item[method];
    assert.equal((await handler(request(fixture, null, method, method === 'PATCH' ? place : undefined, row.id), context)).status, 401);
    assert.equal((await handler(request(fixture, 'bob', method, method === 'PATCH' ? place : undefined, row.id), context)).status, 404);
    const evil = request(fixture, 'alice', method, place, row.id); evil.headers.set('origin', 'https://evil.example');
    assert.equal((await handler(evil, context)).status, 403);
  }
  assert.equal((await item.PATCH(request(fixture, 'alice', 'PATCH', { ...place, label: ' ' }, row.id), context)).status, 400);
  assert.equal((await item.PATCH(request(fixture, 'alice', 'PATCH', { ...place, kind: 'work', label: '회사' }, row.id), context)).status, 200);
  assert.equal(store.rows.get(row.id).label, '회사');
  assert.equal((await item.DELETE(request(fixture, 'alice', 'DELETE', undefined, row.id), context)).status, 200);
  assert.equal(store.rows.size, 0);
  assert.equal((await item.DELETE(request(fixture, 'alice', 'DELETE', undefined, row.id), context)).status, 404);
});

test('create validates private location input, rejects forged owner and cross-origin writes', async () => {
  const fixture = authFixture(); const store = memoryStore(); const { POST, GET } = routes(fixture, store);
  assert.equal(typeof POST, 'function');
  assert.equal((await POST(request(fixture, null, 'POST', place), {})).status, 401);
  const evil = request(fixture, 'alice', 'POST', place); evil.headers.set('origin', 'https://evil.example');
  assert.equal((await POST(evil, {})).status, 403);
  for (const body of [{ ...place, userId: 'bob' }, { ...place, lat: 0 }, { ...place, label: ' ' }, { ...place, kind: 'other' }]) {
    assert.equal((await POST(request(fixture, 'alice', 'POST', body), {})).status, 400);
  }
  const response = await POST(request(fixture, 'alice', 'POST', place), {});
  assert.equal(response.status, 201);
  const own = await (await GET(request(fixture, 'alice'), {})).json();
  assert.equal(own.places.length, 1); assert.equal(own.places[0].label, '집');
  assert.equal((await (await GET(request(fixture, 'bob'), {})).json()).places.length, 0);
});

test('real Auth.js session cookie gates saved places; signed-out and forged cookies never access storage', async () => {
  const fixture = authFixture(); const store = memoryStore();
  const { GET } = routes(fixture, store);
  assert.equal((await GET(request(fixture, null), {})).status, 401);
  const forged = request(fixture, null); forged.headers.set('cookie', 'authjs.session-token=forged');
  assert.equal((await GET(forged, {})).status, 401);
  const response = await GET(request(fixture, 'alice'), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.deepEqual((await response.json()).places, []);
});
