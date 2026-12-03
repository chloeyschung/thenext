import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, elements, text } from './helpers.mjs';

const places = [{ id: 'synthetic-home', label: '합성 집', addressLabel: '합성 주소 A', detail: '', lat: 37.5, lng: 127 }];
function pageDeps(user, fail = false) {
  return { 'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw Error('404'); } }, '@/auth': { auth: async () => user ? { user } : null }, '@/lib/db/queries': { getRoomBySlug: async () => ({ id: 'r', name: '합성 모임' }) }, '@/lib/saved-places/store': { savedPlaceStore: { list: async id => { assert.equal(id, 'owner'); if (fail) throw Error('private lookup failure'); return places; } } }, '@/components/JoinForm': { JoinForm: 'join-form' } };
}
test('self entry supplies current database-session nickname and owner places on first render', async () => {
  const tree = await load('../src/app/room/[slug]/join/page.tsx', pageDeps({ id: 'owner', name: '합성 닉네임' })).default({ params: Promise.resolve({ slug: 'synthetic' }) });
  const form = elements(tree).find(n => n.type === 'join-form');
  assert.equal(form.props.initialName, '합성 닉네임');
  assert.equal(form.props.signedInSelf, true);
  assert.equal(form.props.savedPlaces[0].id, places[0].id);
  assert.ok(form.key.includes('owner'));
});

test('self private lookup failure stays usable and is distinguished from empty and guest', async () => {
  const tree = await load('../src/app/room/[slug]/join/page.tsx', pageDeps({ id: 'owner', name: '합성' }, true)).default({ params: Promise.resolve({ slug: 'synthetic' }) });
  assert.equal(elements(tree).find(n => n.type === 'join-form').props.savedPlacesError, true);
  const guest = await load('../src/app/room/[slug]/join/page.tsx', pageDeps(null)).default({ params: Promise.resolve({ slug: 'synthetic' }) });
  const form = elements(guest).find(n => n.type === 'join-form');
  assert.equal(form.props.signedInSelf, false);
  assert.equal(form.props.initialName, '');
  assert.equal(form.props.savedPlaces.length, 0);
});

function harness() {
  const states = []; let cursor = 0;
  const { JoinForm } = load('../src/components/JoinForm.tsx', { react: { useRef(v) { const i = cursor++; if (!(i in states)) states[i] = { current: v }; return states[i]; }, useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], v => states[i] = v]; } }, 'next/link': { default: 'a' }, '@/components/AddressSearchInput': { AddressSearchInput: 'address-search' }, '@/components/TransportModeToggle': { TransportModeToggle: 'mode-toggle' }, '@/components/ShareLink': { ShareLink: 'share' }, '@/lib/meetings/recent': { rememberRoom: () => true } });
  return props => { cursor = 0; return JoinForm({ slug: 'synthetic', ...props }); };
}
test('signed-in self nickname is immediately editable, visible saved options do not select an arbitrary address or overwrite edits', () => {
  const render = harness(); const props = { initialName: '합성 닉네임', signedInSelf: true, savedPlaces: places };
  let tree = render(props);
  const name = elements(tree).find(n => n.props.type === 'text');
  assert.equal(name.props.value, '합성 닉네임');
  assert.match(text(tree), /내 저장 장소/);
  assert.equal(elements(tree).find(n => n.type === 'address-search').props.value, null);
  name.props.onChange({ target: { value: '직접 편집' } });
  tree = render({ ...props, initialName: '늦은 데이터' });
  assert.equal(elements(tree).find(n => n.props.type === 'text').props.value, '직접 편집');
});
test('manual never consumes actor prefills or saved library; self empty/error and guest states are explicit', () => {
  const manual = harness()({ participationSource: 'manual', initialName: '합성', signedInSelf: true, savedPlaces: places });
  assert.equal(elements(manual).find(n => n.props.type === 'text').props.value, '');
  assert.equal(elements(manual).filter(n => n.type === 'select').length, 0);
  for (const fail of [false, true]) {
    const tree = harness()({ signedInSelf: true, savedPlacesError: fail });
    assert.match(text(tree), fail ? /저장 장소를 불러오지 못했어요/ : /저장한 장소가 없어요/);
    assert.ok(elements(tree).some(n => n.props.href === '/account/places'));
  }
  assert.doesNotMatch(text(harness()({})), /내 저장 장소|저장한 장소가 없어요/);
});
