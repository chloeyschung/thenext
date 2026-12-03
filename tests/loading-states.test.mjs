import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { load, elements, text } from './helpers.mjs';

test('results route streams a read-only saved-results loading skeleton, never implies automatic calculation', () => {
  const { default: Loading } = load('../src/app/room/[slug]/results/loading.tsx');
  const tree = Loading();
  const status = elements(tree).find(n => n.props?.role === 'status');
  assert.ok(status, 'loading needs a live status region');
  assert.equal(status.props['aria-busy'], true);
  assert.match(text(status), /추천을 불러오고 있어요/);
  assert.doesNotMatch(text(status), /계산하는 중/);
  assert.ok(elements(tree).some(n => n.props?.className?.includes?.('progress-indeterminate')));
  assert.equal(elements(tree).filter(n => n.props?.className?.includes?.('skeleton-card')).length, 3);
  const blocks = elements(tree).filter(n => n.props?.className?.split?.(' ').includes('skeleton'));
  assert.equal(blocks.length, 4);
  for (const n of blocks) assert.equal(n.props['aria-hidden'], true);
  assert.doesNotMatch(text(tree), /%|·/, 'no fake percentage or dot-joined copy');
});

test('restaurant search is an explicit POST, then client navigation to the saved snapshot, never a prefetch', () => {
  const page = readFileSync(new URL('../src/app/room/[slug]/results/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /<form method="get"|next\/form/);
  const finder = readFileSync(new URL('../src/components/RestaurantFinder.tsx', import.meta.url), 'utf8');
  assert.match(finder, /method: "POST"/); assert.match(finder, /router\.push\(/); assert.match(finder, /<Spinner \/>/);
  assert.match(finder, /aria-busy=\{pending\}/);
});

test('busy buttons show a decorative spinner while keeping a readable label', () => {
  const { Spinner } = load('../src/components/Spinner.tsx');
  const spinner = Spinner();
  assert.equal(spinner.props['aria-hidden'], true);
  assert.match(spinner.props.className, /spinner/);
  for (const [file, busyLabel] of [['../src/components/CreateRoomForm.tsx', '만드는 중'], ['../src/components/JoinForm.tsx', '제출 중']]) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /<Spinner \/>/);
    assert.match(source, new RegExp(busyLabel));
    assert.match(source, /aria-busy=\{/);
  }
});

test('motion is indeterminate and respects reduced motion', () => {
  const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');
  for (const name of ['spinner', 'progress-indeterminate', 'skeleton']) assert.match(css, new RegExp(`\\.${name}`));
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
});
