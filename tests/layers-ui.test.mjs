import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, rollAll } from '../src/toys/layers/roll.js';
import { summaryText, readUrl } from '../src/toys/layers/ui.js';

test('summary is one line with all three layers', () => {
  const t = summaryText(rollAll(makeRng('x')));
  assert.match(t, /^Outline: .* Mid: .* Fine: .*\.$/);
  assert.ok(!t.includes('\n'));
});

test('readUrl parses seed and ignores unknown themes', () => {
  assert.deepEqual(readUrl('?seed=abc&theme=space'), { seed: 'abc', theme: 'space' });
  assert.deepEqual(readUrl('?theme=nope'), { seed: '', theme: '' });
});

test('the print sheet contains all current prompts and the optional seed', () => {
  const source = readFileSync(new URL('../src/layers.jsx', import.meta.url), 'utf8');
  const sheet = source.split('<section className="layer-roll-print">')[1]?.split('<SiteFooter>')[0];
  assert.ok(sheet);
  assert.match(sheet, /results\.map\(\(\{ item, modifier \}, i\)/);
  assert.match(sheet, /\{LAYER_INFO\[i\]\.title\}/);
  assert.match(sheet, /\{item\}, \{modifier\}/);
  assert.match(sheet, /\{seed && <p[^>]*>Seed: \{seed\}<\/p>\}/);
  assert.doesNotMatch(sheet, /<button\b|\bmode\b/);
});

test('Layer Roll print CSS swaps the interactive page for the prompt sheet', () => {
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const [screen, print] = css.split('@media print');
  assert.match(screen, /\.layer-roll-print\s*\{\s*display: none/);
  assert.ok(print);
  assert.match(print, /\.layer-roll > :not\(\.layer-roll-print\)\s*\{\s*display: none/);
  assert.match(print, /\.layer-roll-print\s*\{\s*display: block/);
});
