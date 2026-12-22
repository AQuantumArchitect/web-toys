import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { advanceCard, artistFor, cardQuery, isRound, newCard, nextRound, parseTable, previousRoll, readUrl, rerollCurrent, stringifyTable, summaryText } from '../src/toys/layers/ui.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const jsx = read('../src/layers.jsx');
const css = read('../src/shape-then-style.css');

test('default game reveals three jobs in order and keeps each earlier entity', () => {
  const first = readUrl('?seed=etch');
  assert.deepEqual(first.results.map((r) => r.role), ['Overarching']);
  const mid = advanceCard(first);
  assert.strictEqual(mid.results[0], first.results[0]);
  const final = advanceCard(mid);
  assert.strictEqual(final.results[1], mid.results[1]);
  assert.deepEqual(final.results.map((r) => r.role), ['Overarching', 'Mid detail', 'Fine detail']);
  assert.equal(new Set(final.results.map((r) => r.kingdom)).size, 3);
  assert.strictEqual(advanceCard(final), final);
  assert.equal(summaryText(mid.results), `Overarching — ${first.results[0].word}. Borrow its silhouette. Mid detail — ${mid.results[1].word}. Borrow its structure or skin.`);
});

test('warmup uses the opening roll and ends after one silhouette', () => {
  const warmup = newCard('w', { theme: 'space', exercise: 'warmup' });
  assert.deepEqual(warmup.results, newCard('w', { theme: 'space' }).results);
  assert.strictEqual(advanceCard(warmup), warmup);
});

test('each active pass can be locked or rerolled without disturbing its predecessors', () => {
  let card = newCard('ink');
  for (let i = 0; i < 3; i++) {
    const earlier = card.results.slice(0, i);
    const locked = { ...card, locked: true };
    assert.strictEqual(rerollCurrent(locked), locked);
    for (let take = 1; take <= 40; take++) {
      card = rerollCurrent(card);
      assert.equal(card.takes[i], take);
      earlier.forEach((r, index) => assert.strictEqual(card.results[index], r));
      assert.equal(new Set(card.results.map((r) => r.kingdom)).size, i + 1);
    }
    if (i < 2) {
      card = advanceCard({ ...card, locked: true });
      assert.equal(card.locked, false);
      assert.equal(card.takes[i + 1], 0);
    }
  }
});

test('previousRoll undoes a re-roll and stops at the first take', () => {
  for (const theme of ['', 'ocean', 'blocky', 'space']) {
    for (const exercise of ['layers', 'warmup']) {
      for (const wildness of ['balanced', 'echo', 'wild']) {
        let card = newCard('pen / ink & 2', { theme, exercise, wildness });
        while (true) {
          assert.strictEqual(previousRoll(card), card);
          const locked = { ...rerollCurrent(card), locked: true };
          assert.strictEqual(previousRoll(locked), locked);
          const rolled = rerollCurrent(rerollCurrent(card));
          assert.deepEqual(previousRoll(rerollCurrent(card)), card);
          const back = previousRoll(rolled);
          assert.deepEqual(readUrl(cardQuery(back)), back);
          back.results.slice(0, -1).forEach((r, i) => assert.strictEqual(r, card.results[i]));
          const next = advanceCard(card);
          if (next === card) break;
          card = next;
        }
      }
    }
  }
});

test('a link replays revealed entities, settings, rerolls and subsequent reveals', () => {
  for (const theme of ['', 'ocean', 'blocky', 'space']) {
    for (const exercise of ['layers', 'warmup']) {
      for (const wildness of ['balanced', 'echo', 'wild']) {
        let card = newCard('pen / ink & 2', { theme, exercise, wildness });
        while (true) {
          card = rerollCurrent(rerollCurrent(card));
          const restored = readUrl(cardQuery(card));
          assert.deepEqual(restored, card);
          const next = advanceCard(card);
          assert.deepEqual(advanceCard(restored), next);
          if (next === card) break;
          card = next;
        }
      }
    }
  }
});

test('the illustrated seed replays its three entities one reveal at a time', () => {
  const first = readUrl('?seed=113436');
  const final = advanceCard(advanceCard(first));
  assert.deepEqual(final.results.map((r) => r.word), ['Teapot', 'Fern', 'Moth']);
  assert.deepEqual(final, readUrl('?seed=113436&draw=0.0.0'));
});

test('legacy links keep seed, filter and depth while malformed options fall back', () => {
  for (const exercise of ['pair', 'twist']) {
    const legacy = readUrl('?seed=old&theme=ocean&exercise=' + exercise + '&draw=1.2');
    assert.deepEqual(legacy, newCard('old', { theme: 'ocean', takes: [1, 2] }));
    assert.equal(cardQuery(legacy), '?seed=old&theme=ocean&draw=1.2');
  }
  for (const search of ['theme=constructor', 'exercise=toString', 'wildness=__proto__',
    'draw=1..3', 'draw=-1', 'draw=0.0.0.0', 'draw=9007199254740992']) {
    assert.deepEqual(readUrl('?seed=old&' + search), newCard('old'));
  }
  const max = rerollCurrent(readUrl('?seed=old&draw=9007199254740991'));
  assert.deepEqual(readUrl(cardQuery(max)), max);
  assert.equal(readUrl('?seed=old&exercise=warmup&draw=2.3.4').results.length, 1);
  assert.ok(readUrl('').seed);
});

test('cards display tags, job, entity and folded hints in order, with plain hints on paper', () => {
  const face = jsx.split('function Prompt(')[1].split('function App(')[0];
  assert.match(face, /result\.kingdom[\s\S]+result\.tags\.join[\s\S]+result\.role[\s\S]+result\.job[\s\S]+result\.word[\s\S]+<details className="feature-hints">\s*<summary>Feature hints/);
  assert.match(face, /printing \? <p className="print-hints">\{hints\}/);
  const pass = jsx.split('function showPass')[1].split('<div className="drawing-game">')[0];
  assert.match(pass, /<h2[\s\S]+Pass \{index \+ 1\}[\s\S]+<Prompt result=\{result\}/);
  assert.match(jsx, /mode === 'party' \? showPass\(results\[step\], step\) : results\.map\(showPass\)/);
  const sheet = jsx.split('<section className="drawing-print"')[1].split('<SiteFooter')[0];
  assert.match(sheet, /Shape Then Style[\s\S]+results\.map[\s\S]+<Prompt result=\{result\} printing[\s\S]+Seed \{seed\}/);
  assert.doesNotMatch(sheet, /<button|\bmode\b/);
  assert.match(css, /\.drawing-print \{ display: none; \}/);
  assert.match(css, /@media print[\s\S]+:not\(\.drawing-print\) \{ display: none; \}[\s\S]+\.drawing-print \{ display: block;/);
});

test('390px layout uses the compact header, wrapping controls and breakable entity words', () => {
  const breakpoint = Number(css.match(/@media \(max-width: (\d+)rem\)/)[1]) * 16;
  assert.ok(390 <= breakpoint);
  assert.match(css, /\.drawing-desk \{ width: min\(100%, 52rem\)/);
  assert.match(css, /\.table-bar, [^{]+\.option-fields \{[^}]+flex-wrap: wrap/);
  assert.match(css, /\.prompt-role \{[^}]+flex-wrap: wrap/);
  assert.match(css, /\.prompt-word \{[^}]+overflow-wrap: anywhere/);
  // iOS Safari zooms the page when a focused control is under 16px; the selects sit in .9rem bars.
  const selectSize = css.match(/\.drawing-game select \{[^}]*font-size: ?([\d.]+)(rem|px)/);
  assert.ok(selectSize, '.drawing-game select must set a font-size');
  assert.ok(Number(selectSize[1]) * (selectSize[2] === 'rem' ? 16 : 1) >= 16, 'Selects need at least 1rem / 16px');
  assert.equal(css.match(/select[^{]*\{[^}]*font-size/g).length, 1, 'No other rule shrinks the selects');
  const viewport = read('../shape-then-style/index.html');
  assert.match(viewport, /width=device-width, initial-scale=1/);
  assert.doesNotMatch(viewport, /maximum-scale|user-scalable/);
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

test('party recap is gated on party mode, completion and several passes', () => {
  assert.match(jsx, /mode === 'party' && complete && passes\.length > 1 &&\s*<ol className="card-recap"/);
});

test('drawing option changes keep the party round', () => {
  const start = jsx.indexOf('function configure');
  assert.ok(start >= 0);
  const body = jsx.slice(start, jsx.indexOf('\n  }\n', start));
  assert.match(body, /setCard\(/);
  assert.doesNotMatch(body, /setRound/);
});

test('only New card and drawing options push a history entry', () => {
  const body = (name) => {
    const start = jsx.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    return jsx.slice(start, jsx.indexOf('\n  }\n', start));
  };
  const count = (pattern) => (jsx.match(pattern) ?? []).length;
  assert.equal(count(/pushState\(/g), 1);
  assert.match(jsx, /if \(pushNext\.current\) window\.history\.pushState\(\{ round \}[^\n]+\n\s*else window\.history\.replaceState\(\{ round \}/);
  // The push flag is only raised where a fresh card is dealt; New card deals through configure.
  assert.equal(count(/pushNext\.current = true/g), 1);
  assert.match(body('configure'), /pushNext\.current = true;\s*setCard\(newCard\(newSeed\(\)/);
  assert.match(body('startRound'), /configure\(\{\}\);\s*setRound\(\(value\) => nextRound\(mode, value\)\)/);
  assert.equal(count(/newSeed\(\)/g), 1, 'only configure deals a fresh seed');
});

test('Back and Forward restore the card and its round, and the listener is removed', () => {
  const start = jsx.indexOf('function restore()');
  assert.ok(start >= 0);
  const effect = jsx.slice(start, jsx.indexOf('}, []);', start));
  assert.match(effect, /readUrl\(window\.location\.search\)[\s\S]+isRound\(dealt\)\) setRound\(dealt\)/);
  // Entries without a round (fragment links) are stamped with the round on show, never pushed.
  assert.match(effect, /else if \(cardQuery\(next\) === shown\.current\.query\) window\.history\.replaceState\(\{ round: shown\.current\.round \}/);
  assert.match(effect, /window\.addEventListener\('popstate', restore\);\s*return \(\) => window\.removeEventListener\('popstate', restore\);/);
});

test('isRound accepts whole rounds from 1 only', () => {
  for (const round of [1, 2, Number.MAX_SAFE_INTEGER]) assert.ok(isRound(round), String(round));
  for (const round of [0, -1, 1.5, '2', 1e300, null, undefined, NaN]) assert.ok(!isRound(round), String(round));
});

test('party table round-trips through storage text', () => {
  for (const table of [{ mode: 'solo', players: 8, round: 12 }, { mode: 'party', players: 2, round: 1 }]) {
    assert.deepEqual(parseTable(stringifyTable(table)), table);
  }
  assert.ok(!cardQuery(newCard('s')).match(/mode|players|round/));
});

test('party table falls back to defaults field by field', () => {
  const defaults = { mode: 'party', players: 3, round: 1 };
  for (const text of [null, '', 'not json', '[]', '7', 'null']) assert.deepEqual(parseTable(text), defaults, String(text));
  for (const players of [1, 9, 'abc', 4.5, null]) assert.equal(parseTable(JSON.stringify({ players })).players, 3);
  assert.equal(parseTable('{"mode":"x"}').mode, 'party');
  for (const round of [0, -1, 1.5, '2', 1e300]) assert.equal(parseTable(JSON.stringify({ round })).round, 1);
  assert.deepEqual(parseTable('{"mode":"solo","players":9,"round":0}'), { mode: 'solo', players: 3, round: 1 });
});

test('nextRound only advances in party mode', () => {
  assert.equal(nextRound('party', 3), 4);
  assert.equal(nextRound('solo', 3), 3);
  const top = parseTable(JSON.stringify({ round: Number.MAX_SAFE_INTEGER - 1 })).round;
  assert.equal(parseTable(JSON.stringify({ round: nextRound('party', top) })).round, Number.MAX_SAFE_INTEGER);
});
