import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as regions from '../src/lib/midpoint/regions.ts';

const center = { lat: 37.5, lng: 127 };
const KM_LAT = 1 / 111;
const KM_LNG = 1 / (111 * Math.cos(center.lat * Math.PI / 180));
const cellOf = (lat, lng) => [Math.round((lat - center.lat) / KM_LAT) + 0, Math.round((lng - center.lng) / KM_LNG) + 0];
const km = (a, b) => Math.hypot((a.lat - b.lat) / KM_LAT, (a.lng - b.lng) / KM_LNG);
/** Endpoints ~7.7 km from center: reach 3.8 km, offset strips at 4 cells. */
const spread = [{ lat: 37.55, lng: 127.06 }, { lat: 37.45, lng: 126.94 }];

/**
 * Offline Kakao Local fixture. `density(i, j)` is the FD6 total_count of grid cell (i north, j east).
 * Documents are spread inside the rect; names come only from the coord2regioncode stub.
 */
function kakao(t, { density = () => 0, dong = () => '합성1동', station = () => null, stations = [], order = 'forward', fail = () => false } = {}) {
  process.env.KAKAO_REST_API_KEY = 'offline';
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url); calls.push(u);
    assert.equal(u.hostname, 'dapi.kakao.com');
    if (fail(u)) return new Response('offline', { status: 503 });
    if (u.pathname === '/v2/local/geo/coord2regioncode.json') {
      const name = dong(Number(u.searchParams.get('y')), Number(u.searchParams.get('x')));
      return Response.json({ documents: name ? [
        { region_type: 'B', region_2depth_name: '합성구', region_3depth_name: '법정동' },
        { region_type: 'H', region_2depth_name: '합성구', region_3depth_name: name },
      ] : [] });
    }
    const code = u.searchParams.get('category_group_code');
    if (code === 'SW8') {
      if (u.searchParams.get('radius') === '500') {
        const found = station(Number(u.searchParams.get('y')), Number(u.searchParams.get('x')));
        return Response.json({ documents: found ? [found] : [] });
      }
      return Response.json({ documents: stations });
    }
    assert.equal(code, 'FD6');
    assert.equal(u.searchParams.get('x'), null, 'density probes use rect, not a radius search');
    const [west, south, east, north] = u.searchParams.get('rect').split(',').map(Number);
    const [i, j] = cellOf((south + north) / 2, (west + east) / 2);
    const count = density(i, j);
    let docs = Array.from({ length: Math.min(15, count) }, (_, k) => ({
      id: `${i}_${j}_${k}`, place_name: `식당 ${k}`, category_group_code: 'FD6',
      x: String(west + (east - west) * (0.3 + k / 50)), y: String(south + (north - south) * (0.4 + k / 60)),
    }));
    if (order === 'reverse') docs = docs.reverse();
    return Response.json({ meta: { total_count: count }, documents: docs });
  });
  return calls;
}

test('commercial proposal probes a fixed bounded 1 km grid and respects the hard Kakao call cap', async t => {
  const calls = kakao(t, { density: () => 100 });
  const result = await regions.proposeRegions(center, spread);
  const rects = calls.filter(u => u.searchParams.get('rect'));
  assert.equal(regions.REGION_GRID_CELLS, 21);
  assert.equal(rects.length, 21);
  assert.equal(new Set(rects.map(u => u.searchParams.get('rect'))).size, 21);
  assert.equal(regions.KAKAO_CALL_CAP, 27);
  assert.ok(calls.length <= regions.KAKAO_CALL_CAP, `${calls.length} Kakao calls`);
  assert.equal(regions.REGION_CAP, 3);
  assert.ok(result.length <= 3);
  for (const u of rects) {
    const [west, south, east, north] = u.searchParams.get('rect').split(',').map(Number);
    assert.ok(Math.abs(north - south - KM_LAT) < 1e-5, 'cells are 1 km tall');
    assert.ok(Math.abs(east - west - KM_LNG) < 1e-5, 'cells are 1 km wide');
  }
  const cells = rects.map(u => { const [w, s, e, n] = u.searchParams.get('rect').split(',').map(Number); return cellOf((s + n) / 2, (w + e) / 2); });
  assert.ok(cells.every(([i, j]) => Math.max(Math.abs(i), Math.abs(j)) <= 4), 'offset strips stay within the bounded reach');
  // Close participants still use a minimum reach without overlapping cells.
  const close = kakao(t, { density: () => 100 });
  await regions.proposeRegions(center, [center]);
  assert.equal(new Set(close.filter(u => u.searchParams.get('rect')).map(u => u.searchParams.get('rect'))).size, 21);
});

test('dense clusters are ranked by place count, kept at least 2 km apart, central area first', async t => {
  const density = (i, j) => i === 0 && j === 0 ? 60 : i === 4 && j === 0 ? 900 : i === 4 && j === 1 ? 800 : i === 0 && j === 4 ? 500 : 5;
  kakao(t, { density });
  const result = await regions.proposeRegions(center, spread);
  assert.deepEqual(result.map(r => r.placeCount), [60, 900, 500]);
  assert.ok(result.every(r => r.basis === 'commercial' && r.source === 'area'));
  assert.deepEqual(result.map(r => r.id), ['area:0:0', 'area:4:0', 'area:0:4']);
  for (let a = 0; a < result.length; a++) for (let b = a + 1; b < result.length; b++) {
    assert.ok(km(result[a], result[b]) >= regions.MIN_SEPARATION_KM, `regions ${a},${b} too close`);
  }
  // Region center is the mean of real sampled places inside the densest cell, not the grid corner.
  assert.deepEqual(cellOf(result[1].lat, result[1].lng), [4, 0]);
});

test('ordering and centers are deterministic regardless of provider document order', async t => {
  const density = (i, j) => 40 + ((((i * 7 + j * 13) % 11) + 11) % 11) * 30;
  kakao(t, { density });
  const forward = await regions.proposeRegions(center, spread);
  kakao(t, { density, order: 'reverse' });
  const reverse = await regions.proposeRegions(center, spread);
  assert.deepEqual(reverse, forward);
  assert.equal(forward.length, 3);
});

test('areas are named only from coord2regioncode (행정동 preferred) plus a station within 500 m', async t => {
  const calls = kakao(t, {
    density: (i, j) => i === 0 && j === 0 ? 300 : 0,
    dong: () => '역삼1동',
    station: (lat, lng) => ({ id: 's1', place_name: '역삼역 2호선', x: String(lng + 0.001), y: String(lat) }),
  });
  const [area] = await regions.proposeRegions(center, [center]);
  assert.equal(area.name, '역삼1동 일대');
  assert.equal(area.nearStation, '역삼역');
  assert.equal(calls.find(u => u.searchParams.get('category_group_code') === 'SW8').searchParams.get('radius'), '500');

  kakao(t, { density: (i, j) => i === 0 && j === 0 ? 300 : 0, dong: () => null });
  const [unnamed] = await regions.proposeRegions(center, [center]);
  assert.equal(unnamed.nearStation, undefined);
  assert.equal(unnamed.name, '이름 없는 상권');
});

test('station results farther than 500 m are never attached as nearby info', async t => {
  kakao(t, { density: (i, j) => i === 0 && j === 0 ? 300 : 0, station: (lat, lng) => ({ id: 'far', place_name: '먼역', x: String(lng + 0.02), y: String(lat) }) });
  const [area] = await regions.proposeRegions(center, [center]);
  assert.equal(area.nearStation, undefined);
});

test('fallback chain: no dense cluster uses separated stations, then a labeled centroid', async t => {
  const stations = [
    { id: '1', place_name: '가역 1호선', x: '127.001', y: '37.501' },
    { id: '2', place_name: '가역 2호선', x: '127.0012', y: '37.5011' },
    { id: '3', place_name: '나역', x: '127.03', y: '37.5' },
  ];
  kakao(t, { density: () => 3, stations: [...stations, { id: 'x-9', place_name: '비숫자역', x: '127.06', y: '37.5' }] });
  const byStation = await regions.proposeRegions(center, [center]);
  assert.deepEqual(byStation.map(r => [r.id, r.name, r.basis, r.source]), [['station:1', '가역', 'station', 'station'], ['station:3', '나역', 'station', 'station']]);

  const calls = kakao(t, { density: () => 3, stations: [], dong: () => '중앙동' });
  const centroid = await regions.proposeRegions(center, [center]);
  assert.deepEqual(centroid.map(r => [r.id, r.name, r.basis, r.source]), [['centroid', '중앙동 중간 지점', 'centroid', 'centroid']]);
  assert.ok(calls.length <= regions.KAKAO_CALL_CAP);

  // Search provider fully down: stop before routing instead of routing an unexamined midpoint.
  const down = kakao(t, { fail: () => true });
  await assert.rejects(regions.proposeRegions(center, [center]), regions.RegionSelectionError);
  assert.equal(down.length, regions.REGION_GRID_CELLS);
});

test('failed cells are skipped, never filled with invented areas', async t => {
  kakao(t, { density: () => 400, fail: u => { const r = u.searchParams.get('rect'); return !!r && Number(r.split(',')[1]) > center.lat; } });
  const result = await regions.proposeRegions(center, spread);
  assert.ok(result.length >= 1);
  assert.ok(result.every(r => cellOf(r.lat, r.lng)[0] <= 0));
});

test('expired calculation owner stops region search before any Kakao request', async t => {
  const { execution } = await import('../src/lib/protections/execution.ts');
  const calls = kakao(t, { density: () => 400 });
  await assert.rejects(execution.run({ assertOwner: async () => false, quotaDenied: false, quotaUnavailable: false }, () => regions.proposeRegions(center, [center])));
  assert.equal(calls.length, 0);
});
