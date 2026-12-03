import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, text } from './helpers.mjs';
const { CandidateCard } = load('../src/components/CandidateCard.tsx');
const base = { id: 'fixture', name: '합성 후보', maxMinutes: 10, totalMinutes: 10, etas: [], phone: '02-0000-0000' };
test('station and legacy candidates never label their phone as a restaurant phone', () => {
  for (const source of ['station', 'fallback', undefined]) {
    const rendered = text(CandidateCard({ rank: 1, candidate: { ...base, source } }));
    assert.doesNotMatch(rendered, /식당 전화|02-0000-0000/);
  }
});
test('restaurant phone is retained only for restaurant candidates', () => {
  assert.match(text(CandidateCard({ rank: 1, candidate: { ...base, source: 'restaurant' } })), /식당 전화 02-0000-0000/);
});
