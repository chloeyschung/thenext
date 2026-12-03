import assert from 'node:assert/strict';
import { test } from 'node:test';
import NextAuth from 'next-auth';
import { NextRequest } from 'next/server.js';
import { buildAuthConfig } from '../src/lib/auth/config.ts';
import { load, elements } from './helpers.mjs';

function fixture() {
  const tokens = new Map(['alice', 'bob'].map(id => [crypto.randomUUID(), id]));
  const adapter = { ...Object.fromEntries(['createUser', 'getUser', 'getUserByEmail', 'getUserByAccount', 'updateUser', 'linkAccount', 'createSession', 'updateSession', 'deleteSession'].map(name => [name, async () => { throw Error(`Unexpected ${name}`); }])), async getSessionAndUser(token) { const id = tokens.get(token); return id ? { session: { sessionToken: token, userId: id, expires: new Date(Date.now() + 30 * 86400000) }, user: { id, name: id } } : null; } };
  const auth = NextAuth(buildAuthConfig({ AUTH_SECRET: 'offline-only-session-secret-of-32-chars' }, adapter));
  return { ...auth, request(user, path, method = 'GET', body, origin = 'http://localhost:3000') { return new NextRequest('http://localhost:3000' + path, { method, headers: { 'x-forwarded-proto': 'http', origin, host: 'localhost:3000', 'content-type': 'application/json', cookie: user ? `authjs.session-token=${[...tokens].find(([, id]) => id === user)?.[0] ?? 'forged'}` : '' }, ...(body ? { body: JSON.stringify(body) } : {}) }); } };
}

test('real session wrapper records creator/joiner only from session, anonymous stays anonymous and cross-origin cannot create account history', async () => {
  const auth = fixture(); const actions = [];
  const deps = { '@/auth': auth, '@/lib/db/queries': {
    createRoom: async (name, userId) => { actions.push({ name, userId }); return { slug: 'aB234xyz', name }; },
    getRoomBySlug: async () => ({ id: 'room', name: '금요일' }),
    addParticipant: async (input, userId) => { actions.push({ input, userId }); return { id: 'participant' }; },
  } };
  const create = load('../src/app/api/rooms/route.ts', deps).POST;
  const join = load('../src/app/api/rooms/[slug]/participants/route.ts', deps).POST;
  const ctx = { params: Promise.resolve({ slug: 'aB234xyz' }) };
  let response = await create(auth.request('alice', '/api/rooms', 'POST', { name: '금요일', userId: 'bob' }), {});
  assert.equal(response.status, 201); assert.equal(actions[0].userId, 'alice'); assert.equal((await response.json()).savedToAccount, true);
  const input = { name: '참여자', addressLabel: '합성', lat: 37.5, lng: 127, transportMode: 'transit', userId: 'bob' };
  response = await join(auth.request('alice', '/api/rooms/aB234xyz/participants', 'POST', input), ctx);
  assert.equal(response.status, 201); assert.equal(actions[1].userId, 'alice'); assert.equal(actions[1].input.userId, undefined);
  assert.equal((await response.json()).roomName, '금요일');
  await join(auth.request(null, '/api/rooms/aB234xyz/participants', 'POST', input), ctx); assert.equal(actions[2].userId, undefined);
  await join(auth.request('forged', '/api/rooms/aB234xyz/participants', 'POST', input), ctx); assert.equal(actions[3].userId, undefined);
  for (const user of ['alice', null, 'forged']) {
    response = await join(auth.request(user, '/api/rooms/aB234xyz/participants', 'POST', { ...input, participationSource: 'manual', participantUserId: 'bob', isMember: true }), ctx);
    assert.equal(response.status, 201);
    const action = actions.at(-1);
    assert.equal(action.userId, user === 'alice' ? 'alice' : undefined);
    assert.equal(action.input.participationSource, 'manual');
    assert.equal(action.input.participantUserId, undefined); assert.equal(action.input.isMember, undefined);
  }
  assert.equal((await join(auth.request('alice', '/api/rooms/aB234xyz/participants', 'POST', { ...input, participationSource: 'forged' }), ctx)).status, 400);
  const before = actions.length;
  assert.equal((await create(auth.request('alice', '/api/rooms', 'POST', { name: 'bad' }, 'https://evil.example'), {})).status, 403);
  assert.equal((await join(auth.request('alice', '/api/rooms/aB234xyz/participants', 'POST', input, 'https://evil.example'), ctx)).status, 403);
  assert.equal(actions.length, before);
});

test('self page resolves actual Auth.js sessions, isolates owners and remounts on account changes; manual reads no private store', async () => {
  const auth = fixture(); const keys = new Set(); const owners = [];
  for (const user of ['alice', 'bob', null, 'forged']) {
    const deps = { 'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw Error('404'); } }, '@/auth': { auth: async () => (await auth.handlers.GET(auth.request(user, '/api/auth/session'))).json() }, '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'room' }) }, '@/components/JoinForm': { JoinForm: 'join-form' }, '@/lib/saved-places/store': { savedPlaceStore: { list: async id => { owners.push(id); return [{ id: id + '-private' }]; } } } };
    const tree = await load('../src/app/room/[slug]/join/page.tsx', deps).default({ params: Promise.resolve({ slug: 'aB234xyz' }) });
    const form = elements(tree).find(n => n.type === 'join-form');
    assert.equal(form.props.initialName, ['alice','bob'].includes(user) ? user : '');
    assert.equal(form.props.savedPlaces.length, ['alice','bob'].includes(user) ? 1 : 0);
    if (form.props.savedPlaces.length) assert.equal(form.props.savedPlaces[0].id, user + '-private');
    keys.add(form.key);
    const manual = await load('../src/app/room/[slug]/add/page.tsx', deps).default({ params: Promise.resolve({ slug: 'aB234xyz' }) });
    assert.equal(elements(manual).find(n => n.type === 'join-form').props.savedPlaces, undefined);
    assert.ok(elements(manual).some(n => n.props.href === '/room/aB234xyz/join'));
  }
  assert.deepEqual(owners, ['alice','bob']); assert.equal(keys.size, 3);
});

test('my meetings read is no-store, session scoped, robust for new accounts, rejects forged cookies and cannot import guest history', async () => {
  const auth = fixture(); const owners = [];
  const { GET } = load('../src/app/api/account/meetings/route.ts', { '@/auth': auth, '@/lib/meetings/store': { meetingStore: { list: async id => { owners.push(id); return []; } } } });
  for (const user of [null, 'forged']) assert.equal((await GET(auth.request(user, '/api/account/meetings?userId=bob'), {})).status, 401);
  assert.deepEqual(owners, []);
  const response = await GET(auth.request('alice', '/api/account/meetings?userId=bob&slug=guestroom'), {});
  assert.equal(response.status, 200); assert.match(response.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(await response.json(), { meetings: [] }); assert.deepEqual(owners, ['alice']);
});
