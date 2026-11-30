import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as regions from '../src/lib/midpoint/regions.ts';
const center = { lat: 37.5, lng: 127 };
const station = (id, lat, lng) => ({ id, name: id, lat, lng, source: 'station' });

test('region proposal probes five distinct bounded geographic seeds and farthest-first caps anchors at three', async t => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  const seeds = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url); assert.equal(u.searchParams.get('category_group_code'), 'SW8');
    const lat = Number(u.searchParams.get('y')); const lng = Number(u.searchParams.get('x'));
    seeds.push([lat, lng]);
    return Response.json({ documents: [{ id: String(seeds.length), place_name: '역 '+seeds.length, x: String(lng), y: String(lat) }] });
  });
  const anchors = await regions.proposeRegions(center, [center, { lat: 37.8, lng: 127.3 }]);
  assert.equal(seeds.length, 5); assert.equal(new Set(seeds.map(JSON.stringify)).size, 5);
  assert.equal(anchors.length, 3);
  assert.equal(anchors[0].id, 'kakao:1');
  assert.ok(anchors.some(c => c.lat !== center.lat || c.lng !== center.lng));
});

test('no stations yields explicitly named centroid anchor, not a claim of optimal region', async t => {
  process.env.KAKAO_REST_API_KEY = 'offline';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ documents: [] }));
  const anchors = await regions.proposeRegions(center, [center]);
  assert.equal(anchors.length, 1); assert.equal(anchors[0].source, 'centroid');
  assert.match(anchors[0].name, /지역 검색 실패.*중심점/);
});

test('restaurant shortlist allocates round-robin across selected regions and dedupes full IDs at five', async t => {
  process.env.KAKAO_REST_API_KEY = 'offline'; let calls = 0;
  const selected = [station('a', 37.5, 127), station('b', 37.6, 127.1)];
  t.mock.method(globalThis, 'fetch', async url => {
    calls++; const u = new URL(url); assert.equal(u.searchParams.get('radius'), '1000');
    assert.equal(u.searchParams.get('query'), '한식');
    const lat = Number(u.searchParams.get('y')); const lng = Number(u.searchParams.get('x'));
    return Response.json({ documents: Array.from({ length: 7 }, (_, i) => ({ id: `${lat}-${i}`, place_name: `같은 식당 이름 ${i} 지점`, category_group_code: 'FD6', x: String(lng), y: String(lat) })) });
  });
  const result = await regions.restaurantsInRegions(selected, '한식');
  assert.equal(calls, 2); assert.equal(result.length, 5);
  assert.deepEqual(result.map(c => c.regionId), ['a', 'b', 'a', 'b', 'a']);
  assert.equal(new Set(result.map(c => c.id)).size, 5);
});
