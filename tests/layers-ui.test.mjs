import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, rollAll, rollLayer } from '../src/toys/layers/roll.js';
import { advanceCard, newCard, readUrl, rerollCurrent, summaryText } from '../src/toys/layers/ui.js';

test('a seeded card starts with just the original outline roll', () => {
  const { seed, theme } = readUrl('?seed=abc&theme=space');
  const card = newCard(seed, theme);
  assert.deepEqual(card.results, [rollAll(makeRng(seed), { theme })[0]]);
  assert.match(summaryText(card.results), /^Outline: .*\.$/);
  assert.doesNotMatch(summaryText(card.results), /Mid:|Fine:/);
});

test('each advance rolls one layer and preserves earlier results', () => {
  const outline = newCard('abc', 'space');
  const mid = advanceCard(outline);
  assert.deepEqual(mid.results.map(({ layer }) => layer), ['outline', 'mid']);
  assert.strictEqual(mid.results[0], outline.results[0]);
  assert.deepEqual(mid.results[1], rollLayer('mid', makeRng('abc:1:0'), { theme: 'space' }));

  const fine = advanceCard(mid);
  assert.deepEqual(fine.results.map(({ layer }) => layer), ['outline', 'mid', 'fine']);
  assert.strictEqual(fine.results[0], mid.results[0]);
  assert.strictEqual(fine.results[1], mid.results[1]);
  assert.deepEqual(fine.results[2], rollLayer('fine', makeRng('abc:2:0'), { theme: 'space' }));
  assert.strictEqual(advanceCard(fine), fine);
});

test('re-roll replaces only the current layer and honors its lock', () => {
  const mid = advanceCard(newCard('abc', 'space'));
  const rerolled = rerollCurrent(mid);
  assert.equal(rerolled.results.length, 2);
  assert.strictEqual(rerolled.results[0], mid.results[0]);
  assert.notDeepEqual(rerolled.results[1], mid.results[1]);
  const locked = { ...rerolled, locked: true };
  assert.strictEqual(rerollCurrent(locked), locked);
  const fine = advanceCard(locked);
  assert.strictEqual(fine.results[1], locked.results[1]);
  assert.equal(fine.locked, false);
});

test('a new card after fine starts with an unlocked outline and a new seed', () => {
  const finished = advanceCard(advanceCard(newCard('abc', 'space')));
  const fresh = newCard('next', finished.theme);
  assert.notEqual(fresh.seed, finished.seed);
  assert.equal(fresh.locked, false);
  assert.equal(fresh.rerolls, 0);
  assert.deepEqual(fresh.results, [rollLayer('outline', makeRng('next'), { theme: 'space' })]);
});

test('summary is one line with all three layers', () => {
  const t = summaryText(rollAll(makeRng('x')));
  assert.match(t, /^Outline: .* Mid: .* Fine: .*\.$/);
  assert.ok(!t.includes('\n'));
});

test('readUrl parses seed and ignores unknown themes', () => {
  assert.deepEqual(readUrl('?seed=abc&theme=space'), { seed: 'abc', theme: 'space' });
  assert.deepEqual(readUrl('?theme=nope'), { seed: '', theme: '' });
});

test('each layer card has a native disclosure that starts closed and reveals labeled extras', () => {
  const source = readFileSync(new URL('../src/layers.jsx', import.meta.url), 'utf8');
  const card = source.split('const layerCard =')[1]?.split('const seg =')[0];
  assert.ok(card);
  assert.match(card, /Layer \{i \+ 1\} of \{LAYER_IDS\.length\} · \{info\.title\}/);
  const disclosure = card.match(/<details\b([^>]*)>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/);
  assert.ok(disclosure);
  const [markup, attributes, label, extras] = disclosure;
  assert.doesNotMatch(attributes, /\bopen\b/);
  assert.match(label, />optional<\/span> more/);
  assert.match(extras, /Twist:<\/strong> \{r\.modifier\}/);
  assert.match(extras, /From:<\/strong> \{r\.category\}/);
  assert.doesNotMatch(card.replace(markup, ''), /r\.(modifier|category)/);
});

test('the print sheet contains all current prompts and the optional seed', () => {
  const source = readFileSync(new URL('../src/layers.jsx', import.meta.url), 'utf8');
  const sheet = source.split('<section className="layer-roll-print">')[1]?.split('<SiteFooter>')[0];
  assert.ok(sheet);
  assert.match(sheet, /results\.map\(\(\{ item, modifier, category \}, i\)/);
  assert.match(sheet, /\{LAYER_INFO\[i\]\.title\}/);
  assert.match(sheet, /\{item\}, \{modifier\}/);
  assert.match(sheet, /From: \{category\}/);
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
