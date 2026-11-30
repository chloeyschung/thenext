import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as options from '../src/lib/midpoint/options.ts';
import { calculationFingerprint } from '../src/lib/protections/results.ts';
import { searchNearbyRestaurants } from '../src/lib/kakao/local.ts';

test('food keyword is optional, normalized, bounded and part of exact policy fingerprint', () => {
  assert.deepEqual(options.normalizeCandidateOptions({ food: '  한식   국수  ' }), { kind: 'restaurant', food: '한식 국수' });
  for (const food of [[], ['한식'], 1, 'a'.repeat(41), '한식\n국수', '\u0000']) assert.throws(() => options.normalizeCandidateOptions({ food }));
  assert.throws(() => options.normalizeCandidateOptions({ kind: 'station', food: '한식' }));
  assert.deepEqual(options.normalizeCandidateOptions({ food: '  ' }), { kind: 'restaurant' });
  const people = [{ id: 'a', name: 'A', lat: 37.5, lng: 127, transportMode: 'transit' }];
  assert.notEqual(calculationFingerprint(people, 'tmap'), calculationFingerprint(people, 'tmap', { food: '한식' }));
  assert.equal(calculationFingerprint(people, 'tmap', { food: ' 한식  국수 ' }), calculationFingerprint(people, 'tmap', { food: '한식 국수' }));
});

test('food search uses actual Kakao keyword + FD6 boundary, rejects wrong category and out-of-radius results', async t => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    assert.equal(u.pathname, '/v2/local/search/keyword.json');
    assert.equal(u.searchParams.get('category_group_code'), 'FD6');
    assert.equal(u.searchParams.get('query'), '한식');
    return Response.json({ documents: [
      { id: '1', place_name: '한식 식당', category_group_code: 'FD6', x: '127.001', y: '37.5' },
      { id: '2', place_name: '카페', category_group_code: 'CE7', x: '127', y: '37.5' },
      { id: '3', place_name: '먼 식당', category_group_code: 'FD6', x: '129', y: '37.5' },
    ] });
  });
  const result = await searchNearbyRestaurants({ lat: 37.5, lng: 127 }, 1000, '한식');
  assert.deepEqual(result.map(c => c.id), ['kakao:1']);
});
