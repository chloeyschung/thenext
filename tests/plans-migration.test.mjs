import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legacyDatabase, migrate } from './plans-fixture.mjs';

test('additive plan migration maps each old room exactly once and preserves originals and quota on repeat', async () => {
  const db = await legacyDatabase();
  try {
    const snapshots = {};
    for (const t of ['rooms','participants','room_memberships','saved_calculation_results','calculation_cache','api_quota_windows']) snapshots[t] = (await db.query(`SELECT row_to_json(t) AS original FROM ${t} t`)).rows;
    await migrate(db); await migrate(db);
    const plans = (await db.query('SELECT * FROM plans')).rows;
    assert.equal(plans.length,1); assert.equal(plans[0].id,'11111111-1111-4111-8111-111111111111');
    assert.equal(plans[0].scheduled_date,null); assert.equal(plans[0].scheduled_time,null); assert.equal(plans[0].timezone,'Asia/Seoul');
    assert.equal(plans[0].created_at.toISOString(),'2026-01-02T03:04:05.000Z');
    assert.equal(plans[0].updated_at.toISOString(),'2026-04-02T03:04:05.000Z');
    assert.equal((await db.query('SELECT * FROM legacy_room_plans')).rows.length,1);
    for (const [t, before] of Object.entries(snapshots)) {
      const after=(await db.query(`SELECT row_to_json(t) AS original FROM ${t} t`)).rows;
      if(t==='participants') for(const row of after) delete row.original.plan_id;
      assert.deepEqual(after,before,t+' originals unchanged');
    }
    const attendees=(await db.query('SELECT plan_id,participant_user_id FROM participants ORDER BY id')).rows;
    assert.ok(attendees.every(p=>p.plan_id===plans[0].id));
    assert.deepEqual(attendees.map(p=>p.participant_user_id),[null,'real-user']);
    await assert.rejects(db.exec(`INSERT INTO participants(room_id,plan_id,name,address_label,lat,lng,transport_mode) VALUES('11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444','x','x',37,127,'car')`));
  } finally { await db.close(); }
});

test('old release inserts between migration and cutover remain visible in initial plans', async () => {
  const db = await legacyDatabase();
  try {
    await migrate(db);
    const id='55555555-5555-4555-8555-555555555555';
    await db.query('INSERT INTO rooms(id,slug,name) VALUES($1,$2,$3)',[id,'oldwrite','legacy writer']);
    await db.query("INSERT INTO participants(room_id,name,address_label,lat,lng,transport_mode) VALUES($1,'legacy','departure',37,127,'car')",[id]);
    assert.equal((await db.query('SELECT plan_id FROM participants WHERE room_id=$1',[id])).rows[0].plan_id,id);
    assert.equal((await db.query('SELECT plan_id FROM legacy_room_plans WHERE room_id=$1',[id])).rows[0].plan_id,id);
    assert.equal((await db.query('SELECT creator_user_id FROM plans WHERE id=$1',[id])).rows[0].creator_user_id,null);
    await migrate(db);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM plans WHERE room_id=$1',[id])).rows[0].n,1);
  } finally { await db.close(); }
});
