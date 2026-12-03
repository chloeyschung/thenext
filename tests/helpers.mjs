import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const nativeRequire = createRequire(import.meta.url);
export function load(file, deps = {}, globals = {}) {
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const resolved = { ...sharedUiDeps(), ...deps };
  runInNewContext(source, { exports, require: id => id in resolved ? resolved[id] : id.startsWith('@/') ? requireAlias(id) : nativeRequire(id), Request, Response, URL, URLSearchParams, ...globals });
  return exports;
}
/** Presentational defaults every isolated render needs; tests can still override them. */
let uiDeps;
export function sharedUiDeps() {
  if (uiDeps) return uiDeps;
  uiDeps = { 'next/form': { default: 'form' }, '@/components/CalculateResults': { CalculateResults: 'calculate-results' } };
  uiDeps['@/components/PlanEditor'] = { PlanEditor: 'plan-editor' };
  uiDeps['@/components/ParticipantActions'] = { ParticipantActions: 'participant-actions' };
  uiDeps['@/lib/plans/input'] = load('../src/lib/plans/input.ts');
  uiDeps['@/components/Spinner'] = load('../src/components/Spinner.tsx');
  // Real tab markup (links, ARIA) with inert hooks, so page tests see actual mode hrefs.
  uiDeps['@/components/ParticipationTabs'] = load('../src/components/ParticipationTabs.tsx', {
    react: { useState: initial => [initial, () => {}], useRef: current => ({ current }), useId: () => 'tabs', useEffect() {} },
    'next/navigation': { useRouter: () => ({ push() {} }) },
  });
  uiDeps['@/components/MeetingList'] = load('../src/components/MeetingList.tsx', {
    react: { useState: initial => [initial, () => {}], useId: () => 'meeting-search' },
    'next/link': { default: 'a' },
  });
  return uiDeps;
}
function requireAlias(id) {
  const base = new URL('../src/' + id.slice(2), import.meta.url).pathname;
  // Components are .tsx; transpile them through load() so JSX works without a bundler.
  return existsSync(base + '.tsx') ? load(base + '.tsx') : nativeRequire(base + '.ts');
}
export function elements(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node.type === 'function') return elements(node.type(node.props));
  return [node, ...elements(node.props?.children)];
}
export function text(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  if (typeof node.type === 'function') return text(node.type(node.props));
  return text(node.props?.children);
}
