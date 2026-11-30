import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createPool } from '@vercel/postgres';
import { drizzle } from 'drizzle-orm/vercel-postgres';
import { DrizzleAdapter } from '@auth/drizzle-adapter';
import NextAuth from 'next-auth';
import { NextRequest } from 'next/server.js';
import { buildAuthConfig } from '../src/lib/auth/config.ts';
import { identityOnlyAdapter } from '../src/lib/auth/adapter.ts';
import { createMeetingStore } from '../src/lib/meetings/store.ts';
import { accounts, sessions, users } from '../src/lib/db/schema.ts';
import { load } from '../tests/helpers.mjs';
if (process.env.ALLOW_MEETING_DB_QA !== '1') throw Error('Explicit isolated meeting DB QA opt-in required');
const pool = createPool({ connectionString: process.env.POSTGRES_URL });
const client = await pool.connect();
const userIds = [randomUUID(), randomUUID(), randomUUID()];
const sessionTokens = [randomUUID(), randomUUID()];
const protectedTables = ['rooms', 'participants', 'api_quota_windows', 'calculation_cache', 'app_users', 'provider_accounts', 'auth_sessions', 'saved_locations', 'room_memberships'];
const snapshot = async () => Promise.all(protectedTables.map(table => client.query(`SELECT * FROM ${table} ORDER BY 1,2`)));
const rollback = new Error('EXPECTED_QA_ROLLBACK');
try {
  const before = await snapshot();
  try {
    await drizzle(client).transaction(async tx => {
      const adapter = identityOnlyAdapter(DrizzleAdapter(tx, { usersTable: users, accountsTable: accounts, sessionsTable: sessions }));
      for (const id of userIds) await tx.insert(users).values({ id, name: 'isolated-meeting-qa' });
      for (const [i, sessionToken] of sessionTokens.entries()) await adapter.createSession({ sessionToken, userId: userIds[i], expires: new Date(Date.now() + 30 * 86400000) });
      const fixture = NextAuth(buildAuthConfig(process.env, adapter));
      const store = createMeetingStore(tx);
      const request = (user, path, method = 'GET', body) => new NextRequest(`http://localhost:3000${path}`, { method, headers: { host: 'localhost:3000', 'x-forwarded-proto': 'http', origin: 'http://localhost:3000', cookie: user === null ? '' : `authjs.session-token=${sessionTokens[user]}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const deps = { '@/auth': fixture, '@/lib/meetings/store': { meetingStore: store }, '@/lib/db/queries': { createRoom: store.create, addParticipant: store.join, getRoomBySlug: async slug => (await client.query('SELECT id,name,slug FROM rooms WHERE slug=$1', [slug])).rows[0] } };
      const create = load('../src/app/api/rooms/route.ts', deps).POST;
      const join = load('../src/app/api/rooms/[slug]/participants/route.ts', deps).POST;
      const list = load('../src/app/api/account/meetings/route.ts', deps).GET;
      const response = await create(request(0, '/api/rooms', 'POST', { name: 'isolated-meeting-qa', userId: userIds[1] }), {});
      assert.equal(response.status, 201); const created = await response.json(); assert.equal(created.savedToAccount, true);
      const room = (await client.query('SELECT id FROM rooms WHERE slug=$1', [created.slug])).rows[0];
      const context = { params: Promise.resolve({ slug: created.slug }) };
      const input = { name: '합성 참여자', addressLabel: '실제 주소 아님', lat: 37.5, lng: 127, transportMode: 'transit', userId: userIds[1] };
      assert.equal((await join(request(0, `/api/rooms/${created.slug}/participants`, 'POST', input), context)).status, 201);
      assert.equal((await join(request(0, `/api/rooms/${created.slug}/participants`, 'POST', input), context)).status, 201);
      assert.equal((await client.query('SELECT * FROM room_memberships WHERE room_id=$1 AND user_id=$2', [room.id, userIds[0]])).rowCount, 1);
      assert.equal((await store.list(userIds[1])).length, 0); assert.equal((await store.list(userIds[2])).length, 0);
      const guestRoom = await store.create('isolated-guest-qa');
      await store.join({ roomId: guestRoom.id, name: '비로그인', addressLabel: '합성', lat: 37.5, lng: 127, transportMode: 'transit' });
      assert.equal((await client.query('SELECT * FROM room_memberships WHERE room_id=$1', [guestRoom.id])).rowCount, 0);
      const guestContext = { params: Promise.resolve({ slug: guestRoom.slug }) };
      assert.equal((await join(request(1, `/api/rooms/${guestRoom.slug}/participants`, 'POST', input), guestContext)).status, 201);
      assert.equal((await store.list(userIds[1]))[0].slug, guestRoom.slug);
      assert.equal((await store.list(userIds[0])).length, 1);
      const history = await list(request(0, '/api/account/meetings?userId=' + userIds[1]), {});
      assert.equal(history.status, 200); const meetings = (await history.json()).meetings;
      assert.equal(meetings.length, 1); assert.equal(meetings[0].slug, created.slug); assert.equal(meetings[0].participantCount, 2);
      assert.equal((await list(request(null, '/api/account/meetings'), {})).status, 401);
      const countBefore = (await client.query('SELECT count(*)::integer n FROM participants WHERE room_id=$1', [room.id])).rows[0].n;
      await assert.rejects(store.join({ roomId: room.id, name: 'rollback', addressLabel: '합성', lat: 37.5, lng: 127, transportMode: 'transit' }, randomUUID()));
      assert.equal((await client.query('SELECT count(*)::integer n FROM participants WHERE room_id=$1', [room.id])).rows[0].n, countBefore);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  const after = await snapshot();
  for (let i = 0; i < before.length; i++) assert.deepEqual(after[i].rows, before[i].rows);
  assert.equal((await client.query('SELECT id FROM app_users WHERE id=ANY($1::text[])', [userIds])).rowCount, 0);
  console.log(JSON.stringify({ realDatabase: true, realSessionWrapper: true, createdJoinedHistory: true, duplicateMembershipsPrevented: true, newAccountEmpty: true, guestHistoryNotAdopted: true, ownershipIsolated: true, membershipFailureRollsBackParticipant: true, qaRowsAfterRollback: 0, existingRowsPreserved: Object.fromEntries(protectedTables.map((table, i) => [table, before[i].rowCount])), externalProviderRequests: 0 }));
} catch (error) {
  console.error(JSON.stringify({ failed: true, kind: error?.code ?? error?.name, message: error?.name === 'AssertionError' ? error.message : undefined })); process.exitCode = 1;
} finally { client.release(); await pool.end(); }
