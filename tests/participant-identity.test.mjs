import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers.mjs';
import { addParticipantSchema } from '../src/lib/validation.ts';

const input = { roomId: 'room', name: '참여자', addressLabel: '서울', lat: 37.5, lng: 127, transportMode: 'transit' };
test('participation intent defaults to self, validates enum and strips client identity claims', () => {
  assert.equal(addParticipantSchema.parse(input).participationSource, 'self');
  assert.equal(addParticipantSchema.parse({ ...input, participationSource: 'manual', participantUserId: 'victim', isMember: true }).participantUserId, undefined);
  assert.equal(addParticipantSchema.safeParse({ ...input, participationSource: 'admin' }).success, false);
});
test('persisted participant identity derives only from authenticated self intent, actor history is separate', async () => {
  const { createMeetingStore } = await import('../src/lib/meetings/store.ts');
  for (const [source, actor, expected] of [['self','alice','alice'], ['manual','alice',null], ['self',undefined,null], ['manual',undefined,null]]) {
    const writes = [];
    const tx = { insert: table => ({ values: values => { writes.push({table, values}); return { returning: async () => [values], onConflictDoNothing: async () => {} }; } }) };
    const store = createMeetingStore({ transaction: async fn => fn(tx) });
    await store.join({ ...input, participationSource: source, participantUserId: 'forged' }, actor);
    assert.equal(writes[0].values.participantUserId, expected);
    assert.equal(writes[0].values.participationSource, undefined);
    assert.equal(writes.length, actor ? 2 : 1);
    if (actor) assert.equal(writes[1].values.userId, actor);
  }
});
test('public participant projection reveals only evidence-backed membership boolean, never account identifiers', () => {
  const { toParticipant } = load('../src/lib/db/queries.ts', { './client': { db: {} }, '../meetings/store': { meetingStore: {} }, '../plans/store': { planStore: {} }, '../homeward': { homewardPlan: () => ({}) }, './schema': {}, '../participants/input': { canManageParticipant: () => false } });
  for (const association of [undefined, null, 'account-private']) {
    const result = toParticipant({ ...input, id: 'p', participantUserId: association });
    assert.equal(result.isMember, Boolean(association));
    assert.equal(result.participantUserId, undefined);
    assert.equal(JSON.stringify(result).includes('account-private'), false);
  }
});
