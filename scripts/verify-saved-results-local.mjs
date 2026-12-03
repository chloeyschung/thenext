// Offline QA only: actual PostgreSQL engine (PGlite), no credentials or network providers.
// Install @electric-sql/pglite in a scratch directory; pass its entry as PGLITE_MODULE.
// node --conditions=react-server --import ./tests/register.mjs scripts/verify-saved-results-local.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../tests/helpers.mjs';
import { protectedResults, storedResults, protectedRestaurants, storedRestaurants, calculationFingerprint } from '../src/lib/protections/results.ts';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
let assertions = 0;
function check(value, message) { assert.ok(value, message); assertions++; }
const sql = async (parts, ...values) => {
  const query = parts.reduce((text, part, i) => text + (i ? '$' + i : '') + part, '');
  const result = await db.query(query, values);
  return { rows: result.rows, rowCount: result.rows.length };
};
const { protectionStore: store } = load('../src/lib/protections/store.ts', {
  'server-only': {}, '@vercel/postgres': { sql },
}, { process });
try {
  await db.exec(readFileSync(new URL('./protections.sql', import.meta.url), 'utf8'));
  await db.query(`INSERT INTO calculation_cache (room_key,fingerprint,payload,cache_until) VALUES
    ('legacy','old','[]','2020-01-01T00:10:00Z'), ('unknown','unknown','[]',NULL)`);
  const before = (await db.query('SELECT * FROM calculation_cache ORDER BY room_key')).rows;
  const quotaBefore = (await db.query('SELECT * FROM api_quota_windows')).rows;
  const migration = readFileSync(new URL('./saved-results.sql', import.meta.url), 'utf8');
  await db.exec(migration); await db.exec(migration);
  assert.deepEqual((await db.query('SELECT * FROM calculation_cache ORDER BY room_key')).rows, before); assertions++;
  assert.deepEqual((await db.query('SELECT * FROM api_quota_windows')).rows, quotaBefore); assertions++;
  check((await store.read('legacy','old')).computedAt === '2020-01-01T00:00:00.000Z', 'legacy actual timestamp recovery');
  check(await store.read('unknown','unknown') === null, 'unknown time must not be invented');
  const a = { candidates: [], computedAt: '2026-11-29T00:00:00.000Z' };
  const b = { candidates: [], computedAt: '2026-11-29T00:20:00.000Z' };
  check(await store.acquire('legacy','A','one'), 'lease acquisition');
  check(await store.read('legacy','old') !== null, 'acquire retains legacy snapshot');
  check(await store.publish('legacy','A','one',a), 'fenced publish A');
  check(await store.acquire('legacy','B','two'), 'independent condition acquire');
  check(await store.publish('legacy','B','two',b), 'publish B');
  assert.deepEqual(JSON.parse(JSON.stringify(await store.read('legacy','A'))), a); assertions++;
  check((await db.query("SELECT count(*)::int AS n FROM saved_calculation_results WHERE room_key='legacy'")).rows[0].n === 3, 'A B old retained past ten minutes');
  const acquired = await Promise.all(['first','second','third'].map(owner => store.acquire('race','A',owner)));
  check(acquired.filter(Boolean).length === 1, 'single room lease under concurrent requests');
  await db.query("UPDATE calculation_cache SET lease_until=clock_timestamp()-interval '1 second' WHERE room_key='race'");
  check(await store.acquire('race','B','successor'), 'expired lease takeover');
  check(!await store.publish('race','A','first',a), 'stale owner publish rejected');
  await store.release('race','first');
  check(await store.isOwner('race','successor'), 'stale release cannot affect successor');
  check(await store.publish('race','B','successor',b), 'successor publish');
  check(await store.read('race','A') === null, 'stale condition was not published');
  const scope = 'offline:reservations';
  await db.query('INSERT INTO api_quota_windows VALUES ($1, ARRAY[]::timestamptz[])', [scope]);
  const reserved = await Promise.all(Array.from({length: 20}, () => store.reserve(scope)));
  check(reserved.filter(Boolean).length === 8, 'shared cap admits exactly eight of twenty');
  check(!await store.reserve('offline:unknown'), 'missing quota row bootstraps exhausted');
  const people = [{ id:'a',name:'A',addressLabel:'x',lat:37,lng:127,transportMode:'car' }];
  const first = await protectedResults('pipeline',people,{store,compute:async()=>[]});
  check(first.status === 'ready', 'initial pipeline publish');
  const failed = await protectedResults('pipeline',people,{store,recalculate:true,compute:async()=>{throw Error('offline failure');}});
  check(failed.status === 'unavailable', 'failed recalc reports failure');
  check((await storedResults('pipeline',people,{store})).computedAt === first.computedAt, 'failed recalc retains prior result');
  check((await store.list('pipeline'))[0].options.step === 'regions', 'region step metadata survives SQL publication');
  const region = { id:'area:0:0', name:'합성', lat:37, lng:127, source:'area', etas:[], maxMinutes:1, totalMinutes:1 };
  await protectedResults('food-selection',people,{store,compute:async()=>[region]});
  const food = await protectedRestaurants('food-selection',people,{store,region:'area:0:0',food:' 한식  국수 ',search:async()=>[]});
  const selection = await storedRestaurants('food-selection',people,{store,region:'area:0:0',food:'한식 국수'});
  check(selection.status === 'cached' && selection.computedAt === food.computedAt && selection.food === '한식 국수', 'empty restaurant result stored under normalized food');
  check((await storedRestaurants('food-selection',people.map(p=>({...p,homeLat:35})),{store,region:'area:0:0',food:'한식 국수'})).status === 'no-regions', 'SQL selection rejects stale participant inputs');
  const fp = calculationFingerprint(people, process.env.TRANSIT_PROVIDER === 'odsay' ? 'odsay' : 'tmap');
  check(await store.acquire('pipeline',fp,'invalid-write'), 'atomic failure setup');
  await assert.rejects(store.publish('pipeline',fp,'invalid-write',{candidates:[],computedAt:'not-a-date'})); assertions++;
  check(await store.isOwner('pipeline','invalid-write'), 'SQL failure rolls back lease release');
  check((await store.read('pipeline',fp)).computedAt === first.computedAt, 'SQL failure retains stored payload');
  console.log(JSON.stringify({ engine:'PGlite PostgreSQL', assertions, providerRequests:0, productionDBAccess:false, migrationIdempotent:true }));
} finally { await db.close(); }
