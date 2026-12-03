import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
// Embedded PostgreSQL is QA-only, installed in scratch, never a production dependency.
const qaRequire = createRequire(process.env.PLAN_QA_PACKAGE ?? join(homedir(), '.hermes/cache/scratch/thenext-plan-qa/package.json'));
const { PGlite } = qaRequire('@electric-sql/pglite');
export async function legacyDatabase() {
  const db = new PGlite();
  await db.exec(`CREATE TABLE rooms(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug varchar(12) UNIQUE NOT NULL, name varchar(100), created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE app_users(id text PRIMARY KEY, name text);
    CREATE TABLE room_memberships(user_id text REFERENCES app_users(id), room_id uuid REFERENCES rooms(id), created_at timestamptz DEFAULT now(), PRIMARY KEY(user_id,room_id));
    CREATE TABLE participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),room_id uuid NOT NULL REFERENCES rooms(id),name varchar(50) NOT NULL,participant_user_id text REFERENCES app_users(id),address_label varchar(200) NOT NULL,lat double precision NOT NULL,lng double precision NOT NULL,transport_mode varchar(10) NOT NULL,home_address_label varchar(200),home_lat double precision,home_lng double precision,return_transport_mode varchar(10),created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE calculation_cache(room_key text PRIMARY KEY,fingerprint text,payload jsonb,cache_until timestamptz,owner text,lease_until timestamptz);
    CREATE TABLE saved_calculation_results(room_key text,fingerprint text,payload jsonb NOT NULL,computed_at timestamptz NOT NULL,PRIMARY KEY(room_key,fingerprint));
    CREATE TABLE api_quota_windows(scope text PRIMARY KEY,reservations timestamptz[] NOT NULL);
    INSERT INTO rooms VALUES ('11111111-1111-4111-8111-111111111111','oldRoom1','오래된 모임','2026-01-02T03:04:05Z');
    INSERT INTO app_users VALUES('real-user','동명이인');
    INSERT INTO room_memberships VALUES('real-user','11111111-1111-4111-8111-111111111111','2026-02-02T03:04:05Z');
    INSERT INTO participants VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','동명이인',NULL,'출발',37.5,127,'car','귀가',37.6,127.1,'transit','2026-03-02T03:04:05Z');
    INSERT INTO participants VALUES('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','동명이인','real-user','본인 출발',37.4,127.2,'transit',NULL,NULL,NULL,NULL,'2026-03-03T03:04:05Z');
    INSERT INTO saved_calculation_results VALUES('11111111-1111-4111-8111-111111111111','A','[{"id":"candidate-original","lat":37.55,"lng":127.05}]','2026-04-02T03:04:05Z');
    INSERT INTO calculation_cache VALUES('11111111-1111-4111-8111-111111111111','A','[{"id":"candidate-original"}]','2026-04-02T03:14:05Z','old-owner','2026-04-02T03:07:05Z');
    INSERT INTO api_quota_windows VALUES('tmap:summary',ARRAY['2026-04-02T03:04:05Z'::timestamptz]);`);
  return db;
}
export async function migrate(db) { await db.exec(await readFile(new URL('../scripts/plans.sql',import.meta.url),'utf8')); }
