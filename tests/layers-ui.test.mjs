import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { advanceCard, artistFor, cardQuery, newCard, readUrl, rerollCurrent, summaryText } from '../src/toys/layers/ui.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const jsx = read('../src/layers.jsx');
const css = read('../src/shape-then-style.css');

test('default game reveals one shape, followed by a style for the same outline', () => {
  const shape = readUrl('?seed=etch');
  assert.deepEqual(shape.results.map((r) => r.role), ['Shape']);
  const pair = advanceCard(shape);
  assert.strictEqual(pair.results[0], shape.results[0]);
  assert.deepEqual(pair.results.map((r) => r.role), ['Shape', 'Style']);
  assert.notEqual(pair.results[0].kingdom, pair.results[1].kingdom);
  assert.strictEqual(advanceCard(pair), pair);
  assert.match(summaryText(pair.results), /^Shape: .* Style: .*\.$/);
  assert.doesNotMatch(summaryText(pair.results), /\n|Twist:/);
});

test('warmup stops at shape and the optional third pass supplies a drawable gesture', () => {
  const warmup = newCard('w', 'space', 'warmup');
  assert.strictEqual(advanceCard(warmup), warmup);
  const pair = advanceCard(newCard('w', 'space', 'twist'));
  const final = advanceCard(pair);
  assert.strictEqual(final.results[0], pair.results[0]);
  assert.strictEqual(final.results[1], pair.results[1]);
  assert.equal(final.results[2].role, 'Twist');
  assert.ok(['Emotion', 'Action'].includes(final.results[2].category));
  assert.strictEqual(advanceCard(final), final);
});

test('lock protects the active pass, then releases for the next artist', () => {
  const shape = rerollCurrent(newCard('ink'));
  const locked = { ...shape, locked: true };
  assert.strictEqual(rerollCurrent(locked), locked);
  const next = advanceCard(locked);
  assert.equal(next.locked, false);
  assert.strictEqual(next.results[0], shape.results[0]);
  for (let card = next, i = 0; i < 40; i++) {
    card = rerollCurrent(card);
    assert.strictEqual(card.results[0], shape.results[0]);
    assert.notEqual(card.results[1].kingdom, shape.results[0].kingdom);
    assert.deepEqual(card.takes, [1, i + 1]);
  }
});

test('a link replays every revealed prompt, including rerolls and subsequent reveals', () => {
  for (const theme of ['', 'ocean', 'blocky', 'space']) {
    for (const exercise of ['pair', 'twist', 'warmup']) {
      let card = newCard('pen / ink & 2', theme, exercise);
      do {
        card = rerollCurrent(rerollCurrent(card));
        const restored = readUrl(cardQuery(card));
        assert.deepEqual(restored, card);
        assert.deepEqual(advanceCard(restored), advanceCard(card));
        if (advanceCard(card) === card) break;
        card = advanceCard(card);
      } while (true);
    }
  }
});

test('legacy URLs keep pack IDs, malformed options fall back to a fresh shape', () => {
  assert.deepEqual(readUrl('?seed=old&theme=ocean'), newCard('old', 'ocean'));
  for (const search of ['theme=constructor', 'exercise=toString', 'draw=1..3', 'draw=-1',
    'draw=0.0.0.0', 'draw=9007199254740992']) {
    assert.deepEqual(readUrl('?seed=old&' + search), newCard('old'));
  }
  const max = rerollCurrent(readUrl('?seed=old&draw=9007199254740991'));
  assert.deepEqual(readUrl(cardQuery(max)), max);
  assert.equal(readUrl('?seed=old&exercise=warmup&draw=2.3.4').results.length, 1);
  assert.ok(readUrl('').seed);
});

test('category, role and hint precede the prominent word on screen and paper', () => {
  const face = jsx.split('function Prompt(')[1].split('function App(')[0];
  assert.match(face, /result\.kingdom[\s\S]+result\.category[\s\S]+result\.role[\s\S]+result\.hint[\s\S]+result\.word/);
  const pass = jsx.split('function showPass')[1].split('<div className="drawing-game">')[0];
  assert.match(pass, /<h2[\s\S]+Pass \{index \+ 1\}[\s\S]+<Prompt result=\{result\}/);
  assert.doesNotMatch(pass, /<details/);
  assert.match(jsx, /<details className="draw-options">\s*<summary>Drawing options/);
  assert.match(jsx, /mode === 'party' \? showPass\(results\[step\], step\) : results\.map\(showPass\)/);
  const sheet = jsx.split('<section className="drawing-print"')[1].split('<SiteFooter')[0];
  assert.match(sheet, /Shape Then Style[\s\S]+results\.map[\s\S]+<Prompt result=\{result\}[\s\S]+Seed \{seed\}/);
  assert.doesNotMatch(sheet, /<button|\bmode\b/);
  assert.match(css, /\.drawing-print \{ display: none; \}/);
  assert.match(css, /@media print[\s\S]+:not\(\.drawing-print\) \{ display: none; \}[\s\S]+\.drawing-print \{ display: block;/);
});

test('390px layout uses the compact header, wrapping controls and breakable prompt words', () => {
  const breakpoint = Number(css.match(/@media \(max-width: (\d+)rem\)/)[1]) * 16;
  assert.ok(390 <= breakpoint);
  assert.match(css, /\.drawing-desk \{ width: min\(100%, 52rem\)/);
  assert.match(css, /\.table-bar, [^{]+\.option-fields \{[^}]+flex-wrap: wrap/);
  assert.match(css, /\.prompt-role \{[^}]+flex-wrap: wrap/);
  assert.match(css, /\.prompt-word \{[^}]+overflow-wrap: anywhere/);
  assert.match(read('../shape-then-style/index.html'), /width=device-width, initial-scale=1/);
});

test('artistFor rotates the starting artist each round and wraps at the player count', () => {
  const grid = (players) => [1, 2, 3].map((r) => [0, 1, 2].map((i) => artistFor(r, i, players)));
  assert.deepEqual(grid(2), [[1, 2, 1], [2, 1, 2], [1, 2, 1]]);
  assert.deepEqual(grid(8), [[1, 2, 3], [2, 3, 4], [3, 4, 5]]);
  assert.equal(artistFor(8, 0, 8), 8);
  assert.equal(artistFor(9, 0, 8), 1);
});

test('party mode reads players outside the select and announces the artist', () => {
  const jsx = readFileSync(new URL('../src/layers.jsx', import.meta.url), 'utf8');
  assert.match(jsx, /artistFor\(round, step \+ 1, players\)/);
  assert.match(jsx, /Artist \$\{artistFor\(round, step, players\)\}/);
});
