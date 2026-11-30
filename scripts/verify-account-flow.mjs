// Explicit opt-in integration check. All synthetic writes are rolled back.
// node --env-file=.env.local --conditions=react-server --import ./tests/register.mjs scripts/verify-account-flow.mjs --allow-db-test
import assert from 'node:assert/strict';
import { createPool } from '@vercel/postgres';
import { drizzle } from 'drizzle-orm/vercel-postgres';
import { eq } from 'drizzle-orm';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import NextAuth from 'next-auth';
import { NextRequest } from 'next/server.js';
import { buildAuthConfig } from '../src/lib/auth/config.ts';
import { createMeetingStore } from '../src/lib/meetings/store.ts';
import { createProfileStore } from '../src/lib/profile/store.ts';
import * as schema from '../src/lib/db/schema.ts';
import { load, elements, text } from '../tests/helpers.mjs';

if (!process.argv.includes('--allow-db-test')) throw Error('Explicit --allow-db-test is required');
const pool = createPool();
const client = await pool.connect();
const database = drizzle(client, { schema });
const userId = crypto.randomUUID();
const otherId = crypto.randomUUID();
const token = crypto.randomUUID();
let slugs = [];
const rollback = new Error('intentional-test-rollback');
try {
  try {
    await database.transaction(async tx => {
      await tx.insert(schema.users).values([{ id: userId, name: '검증 전' }, { id: otherId, name: '다른 계정' }]);
      await tx.insert(schema.accounts).values({ userId, provider: 'kakao', providerAccountId: crypto.randomUUID(), type: 'oauth' });
      await tx.insert(schema.sessions).values({ userId, sessionToken: token, expires: new Date(Date.now() + 30 * 86400000) });
      const adapter = DrizzleAdapter(tx, { usersTable: schema.users, accountsTable: schema.accounts, sessionsTable: schema.sessions });
      const auth = NextAuth(buildAuthConfig({ AUTH_SECRET: 'offline-integration-secret-at-least-32-chars' }, adapter));
      const store = createMeetingStore(tx);
      const profileStore = createProfileStore(tx);
      const req = (path, method = 'GET', body, signedIn = true) => new NextRequest('http://localhost:3000' + path, { method, headers: { host: 'localhost:3000', 'x-forwarded-proto': 'http', origin: 'http://localhost:3000', 'content-type': 'application/json', ...(signedIn ? { cookie: `authjs.session-token=${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const create = load('../src/app/api/rooms/route.ts', { '@/auth': auth, '@/lib/db/queries': { createRoom: store.create } }).POST;
      for (const signedIn of [true, false]) {
        const response = await create(req('/api/rooms', 'POST', { name: '롤백 검증 모임' }, signedIn), {});
        assert.equal(response.status, 201);
        const room = await response.json(); slugs.push(room.slug);
        assert.equal(room.savedToAccount, signedIn);
      }
      const meetings = await store.list(userId);
      assert.equal(meetings.length, 1); assert.equal(meetings[0].slug, slugs[0]);
      assert.equal((await store.list(otherId)).length, 0);
      const routes = load('../src/app/api/account/profile/route.ts', { '@/auth': auth, '@/lib/profile/store': { profileStore } });
      const response = await routes.PATCH(req('/api/account/profile', 'PATCH', { name: '  검증 후  ' }), {});
      assert.equal(response.status, 200); assert.equal((await response.json()).profile.name, '검증 후');
      const profileResponse = await routes.GET(req('/api/account/profile'), {});
      const profile = (await profileResponse.json()).profile;
      assert.equal(profile.name, '검증 후'); assert.deepEqual(profile.providers, ['kakao']);
      assert.equal((await profileStore.get(otherId)).name, '다른 계정');
      // Render actual signed-in server components with the real transaction-backed account data.
      const pageAuth = { auth: async () => { const session = await auth.handlers.GET(req('/api/auth/session')); return session.json(); }, signOut() {} };
      const { default: Account } = load('../src/app/account/page.tsx', { '@/auth': pageAuth, '@/lib/profile/store': { profileStore }, '@/components/ProfileEditor': { ProfileEditor: 'profile-editor' }, 'next/link': { default: 'a' }, 'next/navigation': { redirect(path) { throw Error(path); } } });
      const account = await Account();
      assert.match(text(account), /마이페이지/);
      assert.equal(elements(account).find(n => n.type === 'profile-editor').props.initialName, '검증 후');
      assert.ok(elements(account).some(n => n.props.href === '/#create-meeting'));
      assert.ok(elements(account).some(n => n.props.href === '/account/places'));
      const { MeetingsSection } = load('../src/components/MeetingsSection.tsx', { '@/auth': pageAuth, '@/lib/meetings/store': { meetingStore: store }, '@/components/RecentRooms': { RecentRooms: 'recent-rooms' }, 'next/link': { default: 'a' } });
      assert.ok(elements(await MeetingsSection()).some(n => n.props.href === `/room/${slugs[0]}`));
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal((await database.select().from(schema.users).where(eq(schema.users.id, userId))).length, 0);
  for (const slug of slugs) assert.equal((await database.select().from(schema.rooms).where(eq(schema.rooms.slug, slug))).length, 0);
  console.log('PASS: real Auth.js database sessions, signed-in and guest room creation, membership isolation, nickname persistence/readback, signed-in account and meeting server UI; all synthetic rows rolled back and absence verified. No provider/routing calls.');
} finally { client.release(); await pool.end(); }
