import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readSource = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');

test('each page has a skip link before a unique, focusable main target', () => {
  const targets = new Set();
  for (const file of ['Landing.jsx', 'Lobber.jsx', 'layers.jsx']) {
    const source = readSource(file);
    const skip = /<a className="skip-link" href="#([\w-]+)">Skip to content<\/a>/.exec(source);
    assert.ok(skip, `${file} skip link`);
    const [, target] = skip;
    assert.ok(!targets.has(target), `Duplicate target across pages: ${target}`);
    targets.add(target);
    assert.equal(source.split(`id="${target}"`).length - 1, 1);
    const main = source.indexOf(`<main id="${target}" tabIndex={-1}`);
    assert.ok(main > skip.index, `${file} skip link should precede its main target`);
  }
});

test('drawing controls have native keyboard behavior, names, state and announcements', () => {
  const source = readSource('layers.jsx');
  const buttons = source.match(/<button\b.*?<\/button>/gs);
  assert.ok(buttons.length);
  for (const tag of buttons) assert.ok(tag.includes('type="button"'));
  for (const action of ['setMode(id)', 'setCard(previousRoll)', 'setCard(rerollCurrent)', 'locked: !value.locked',
    'complete ? startRound', 'copy(true)', 'copy(false)', 'window.print()']) {
    assert.ok(buttons.some((tag) => tag.includes(action)), action);
  }
  assert.match(source, /aria-pressed=\{mode === id\}/);
  assert.match(source, /aria-pressed=\{locked\}/);
  assert.match(source, /disabled=\{locked\}/);
  assert.match(source, /aria-label=\{`Previous roll \$\{result.role\}`\}/);
  assert.match(source, /role="status" aria-atomic="true"/);
  for (const label of ['Players', 'Theme pack', 'Exercise', 'Wildness']) {
    assert.match(source, new RegExp('<label>' + label + '\\s*<select'));
  }
  assert.match(source, /<details className="feature-hints">\s*<summary>Feature hints[\s\S]+result\.word/);
  assert.match(readSource('shape-then-style.css'), /summary:focus-visible \{ outline:/);
  assert.doesNotMatch(source, /tabIndex=\{(?!-1\})|onKeyDown=|onKeyUp=/);
});

test('shared styles provide keyboard focus and suppress decorative motion on request', () => {
  const css = readSource('index.css');
  assert.match(css, /a\[href\]:focus-visible,\s*button:focus-visible,[^{]+\{\s*outline:/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.dice-roll\s*\{\s*animation:\s*none/);
  assert.match(readSource('layers.jsx'), /motion-safe:active:translate-y-px/);
});

test('drawing share status re-announces and clears', () => {
  const source = readSource('layers.jsx');
  const copy = source.slice(source.indexOf('async function copy'), source.indexOf('function showPass'));
  assert.match(copy, /clearTimer\(\);\s*setNotice\(''\);\s*try \{/);
  assert.ok(copy.indexOf("setNotice('')") < copy.indexOf('writeText'));
  assert.match(copy, /setTimeout\(\(\) => setNotice\(''\), 2000\)/);
  assert.doesNotMatch(copy.slice(copy.indexOf('catch')), /setNotice/);
  assert.match(source, /clearTimeout\(timer\.current\)/);
  assert.match(source, /useEffect\(\(\) => clearTimer, \[\]\)/);
});
