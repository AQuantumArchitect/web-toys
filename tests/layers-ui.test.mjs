import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  advanceCard, artistFor, artistLabel, cardQuery, clockText, clockWords, isRound, newCard, nextRound, optionLabels, parseTable, passHeading,
  nameLimit, previousRoll, readUrl, rerollCurrent, sheetFooter, stringifyTable, summaryText, tableDefaults,
} from '../src/toys/layers/ui.js';
import { themes, wildnessLevels } from '../src/toys/layers/roll.js';

const packs = ['', ...Object.keys(themes)];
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
  for (const theme of packs) {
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
  for (const theme of packs) {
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
  assert.match(pass, /<h2[\s\S]+\{passHeading\(index, passes\.length, partyTable\)\}[\s\S]+<Prompt result=\{result\}/);
  assert.match(jsx, /mode === 'party' \? showPass\(results\[step\], step\) : results\.map\(showPass\)/);
  const sheet = jsx.split('<section className="drawing-print"')[1].split('<SiteFooter')[0];
  assert.match(sheet, /Shape Then Style[\s\S]+results\.map[\s\S]+<Prompt result=\{result\} printing[\s\S]+sheetFooter\(card, partyTable\)/);
  assert.match(sheet, /<h2>\{passHeading\(i, passes\.length, partyTable\)\}<\/h2>/);
  assert.match(jsx, /summaryText\(results, partyTable\)/);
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
  assert.match(jsx, /Pass the paper to \$\{artistLabel\(partyTable, step \+ 1\)\}/);
  assert.match(jsx, /Pass \{step \+ 1\}\.\{mode === 'party' \? ` \$\{artistLabel\(partyTable, step\)\}\.`/);
  assert.match(jsx, /Pass \{i \+ 1\} · \{artistLabel\(partyTable, i\)\} ·/);
  // Every artist label goes through artistLabel; the only literal "Artist" is the name field's own label.
  assert.doesNotMatch(jsx, /artistFor/);
  assert.deepEqual(jsx.match(/Artist [{$]/g), ['Artist {']);
  assert.match(jsx, /const partyTable = \{ mode, players, round, names \};/);
});

test('passHeading and summaryText use player names and fall back to Artist N', () => {
  const { results } = readUrl('?seed=113436&draw=0.0.0');
  const party = { mode: 'party', players: 3, round: 2, names: ['Ana', '  Bo Lee  ', '   '] };
  assert.deepEqual([0, 1, 2].map((i) => artistLabel(party, i)), ['Bo Lee', 'Artist 3', 'Ana']);
  assert.deepEqual([0, 1, 2].map((i) => passHeading(i, 3, party)), ['Pass 1 of 3 · Bo Lee', 'Pass 2 of 3 · Artist 3', 'Pass 3 of 3 · Ana']);
  assert.equal(summaryText(results, party), 'Bo Lee: Overarching — Teapot. Borrow its silhouette. '
    + 'Artist 3: Mid detail — Fern. Borrow its structure or skin. Ana: Fine detail — Moth. Borrow its little details.');
  // Blank, missing or junk names give exactly the old labels; solo text names nobody.
  const plain = { mode: 'party', players: 3, round: 2 };
  for (const names of [undefined, null, [], ['', ' '], [7, null, {}]]) {
    assert.equal(summaryText(results, { ...plain, names }), summaryText(results, plain), JSON.stringify(names));
    assert.deepEqual([0, 1, 2].map((i) => passHeading(i, 3, { ...plain, names })), ['Pass 1 of 3 · Artist 2', 'Pass 2 of 3 · Artist 3', 'Pass 3 of 3 · Artist 1']);
  }
  assert.equal(summaryText(results, { ...party, mode: 'solo' }), summaryText(results));
  assert.equal(passHeading(0, 3, { ...party, mode: 'solo' }), 'Pass 1 of 3');
  // Seats past the player count are ignored, and labels are capped like stored names.
  assert.equal(artistLabel({ mode: 'party', players: 2, round: 1, names: ['A', 'B', 'C'] }, 2), 'A');
  assert.equal(artistLabel({ round: 1, players: 2, names: ['x'.repeat(40)] }, 0), 'x'.repeat(24));
});

test('party print and copy text name each pass artist; solo text stays unchanged', () => {
  const { results } = readUrl('?seed=113436&draw=0.0.0');
  const party = { mode: 'party', players: 3, round: 2 };
  const solo = { ...party, mode: 'solo' };
  const plain = 'Overarching — Teapot. Borrow its silhouette. Mid detail — Fern. Borrow its structure or skin. Fine detail — Moth. Borrow its little details.';
  assert.equal(summaryText(results, party), plain.replace('Overarching', 'Artist 2: Overarching')
    .replace('Mid detail', 'Artist 3: Mid detail').replace('Fine detail', 'Artist 1: Fine detail'));
  assert.equal(summaryText(results, solo), plain);
  assert.equal(summaryText(results), plain);
  assert.deepEqual([0, 1, 2].map((i) => passHeading(i, 3, party)), ['Pass 1 of 3 · Artist 2', 'Pass 2 of 3 · Artist 3', 'Pass 3 of 3 · Artist 1']);
  assert.deepEqual([0, 1, 2].map((i) => passHeading(i, 3, solo)), ['Pass 1 of 3', 'Pass 2 of 3', 'Pass 3 of 3']);
  const card = (query) => readUrl(`?seed=113436${query}`);
  assert.equal(sheetFooter(card(''), party), 'All entities · Three passes · Round 2 · Seed 113436');
  assert.equal(sheetFooter(card(''), solo), 'All entities · Three passes · Seed 113436');
  assert.equal(sheetFooter(card('&wildness=balanced'), solo), 'All entities · Three passes · Seed 113436');
  assert.equal(sheetFooter(card('&theme=kitchen&wildness=echo'), party), 'Kitchen · Three passes · Similar tags · Round 2 · Seed 113436');
  assert.equal(sheetFooter(card('&wildness=wild'), solo), 'All entities · Three passes · Distant tags · Seed 113436');
  // Wildness never changes a one-pass deal, so the warmup footer leaves it out.
  assert.equal(sheetFooter(card('&exercise=warmup&wildness=wild'), party), 'All entities · Silhouette warmup · Round 2 · Seed 113436');
  assert.equal(sheetFooter(card('&exercise=warmup&wildness=echo'), solo), 'All entities · Silhouette warmup · Seed 113436');
});

test('option labels name a non-Balanced wildness from wildnessLevels only when it changes the deal', () => {
  for (const [id, label] of Object.entries(wildnessLevels)) {
    const labels = optionLabels(readUrl(`?seed=1&wildness=${id}`));
    assert.deepEqual(labels, id === 'balanced' ? ['All entities', 'Three passes'] : ['All entities', 'Three passes', label]);
    assert.deepEqual(optionLabels(readUrl(`?seed=1&exercise=warmup&wildness=${id}`)), ['All entities', 'Silhouette warmup']);
  }
  const summary = jsx.split('<details className="draw-options">')[1].split('</summary>')[0];
  assert.match(summary, /<span>\{optionLabels\(card\)\.join\(' · '\)\}<\/span>/);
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
  for (const table of [
    { mode: 'solo', players: 8, round: 12, timer: 0, names: [] },
    { mode: 'party', players: 2, round: 1, timer: 5, names: ['Ana', '', 'Bo Lee'] },
  ]) {
    assert.deepEqual(parseTable(stringifyTable(table)), table);
  }
  for (const timer of [0, 1, 2, 3, 5]) {
    assert.equal(parseTable(stringifyTable({ mode: 'party', players: 3, round: 1, timer })).timer, timer);
  }
  let card = newCard('s');
  while (true) {
    for (const query of [cardQuery(card), cardQuery(rerollCurrent(card))]) {
      assert.ok(!query.match(/mode|players|round|timer|names/), query);
    }
    // Even a card object carrying table fields only links the card itself.
    const named = cardQuery({ ...card, mode: 'party', names: ['Ana', 'Bo Lee'] });
    assert.equal(named, cardQuery(card));
    assert.ok(!named.match(/names|Ana|Bo/), named);
    const next = advanceCard(card);
    if (next === card) break;
    card = next;
  }
});

test('party table falls back to defaults field by field', () => {
  const defaults = { mode: 'party', players: 3, round: 1, timer: 0, names: [] };
  assert.deepEqual(tableDefaults, defaults);
  for (const text of [null, '', 'not json', '[]', '7', 'null']) assert.deepEqual(parseTable(text), defaults, String(text));
  for (const players of [1, 9, 'abc', 4.5, null]) assert.equal(parseTable(JSON.stringify({ players })).players, 3);
  assert.equal(parseTable('{"mode":"x"}').mode, 'party');
  for (const round of [0, -1, 1.5, '2', 1e300]) assert.equal(parseTable(JSON.stringify({ round })).round, 1);
  for (const timer of [4, -1, '3', null, 1.5, 10]) assert.equal(parseTable(JSON.stringify({ timer })).timer, 0, String(timer));
  assert.deepEqual(parseTable('{"mode":"solo","players":9,"round":0,"timer":4}'), { mode: 'solo', players: 3, round: 1, timer: 0, names: [] });
});

test('party table stores trimmed, capped player names field by field', () => {
  const table = { mode: 'party', players: 3, round: 2, timer: 0 };
  // Round trip: names are trimmed on the way into storage and come back as plain strings.
  const stored = stringifyTable({ ...table, names: ['  Ana ', 'Bo Lee', ''] });
  assert.deepEqual(JSON.parse(stored).names, ['Ana', 'Bo Lee', '']);
  assert.deepEqual(parseTable(stored), { ...table, names: ['Ana', 'Bo Lee', ''] });
  // Junk entries fall back to blank one by one, without disturbing their neighbours or other fields.
  assert.deepEqual(parseTable(JSON.stringify({ ...table, names: [7, 'Cy', null, { a: 1 }, ['x'], true, ' Dee '] })),
    { ...table, names: ['', 'Cy', '', '', '', '', 'Dee'] });
  for (const names of ['Ana', 7, null, { 0: 'Ana' }, true]) {
    assert.deepEqual(parseTable(JSON.stringify({ ...table, names })), { ...table, names: [] }, JSON.stringify(names));
  }
  assert.deepEqual(parseTable(JSON.stringify({ players: 99, names: ['Ana'] })).names, ['Ana']);
  // Cap: at most 24 characters per name (trimmed again after the cut) and one entry per possible seat.
  assert.equal(nameLimit, 24);
  const capped = parseTable(JSON.stringify({ names: ['x'.repeat(30), `${'y'.repeat(23)}  z`] })).names;
  assert.deepEqual(capped, ['x'.repeat(24), 'y'.repeat(23)]);
  assert.equal(parseTable(JSON.stringify({ names: Array(20).fill('A') })).names.length, 8);
  // A fresh table has its own empty list, so editing one never edits the defaults.
  parseTable(null).names.push('Ana');
  assert.deepEqual(tableDefaults.names, []);
});

test('clockText shows m:ss, rounds partial seconds up and clamps at 0:00', () => {
  assert.equal(clockText(0), '0:00');
  assert.equal(clockText(999), '0:01');
  assert.equal(clockText(1000), '0:01');
  assert.equal(clockText(65000), '1:05');
  assert.equal(clockText(300000), '5:00');
  assert.equal(clockText(-5000), '0:00');
  assert.equal(clockText(NaN), '0:00');
});

test('clockWords speaks the same time without colons', () => {
  assert.equal(clockWords(60000), '1 minute');
  assert.equal(clockWords(300000), '5 minutes');
  assert.equal(clockWords(65000), '1 minute 5 seconds');
  assert.equal(clockWords(41200), '42 seconds');
  assert.equal(clockWords(1000), '1 second');
  assert.equal(clockWords(-1), '0 seconds');
});

test('the pass timer is a table setting that never starts a fresh card', () => {
  const bar = jsx.split('<div className="table-bar">')[1].split('<details className="draw-options">')[0];
  const setting = bar.slice(bar.indexOf('Pass timer'));
  assert.ok(setting.includes('<select'), 'Pass timer select sits in the table bar');
  // Outside the party-only block, so solo mode shows it too.
  const partyOnly = bar.split("{mode === 'party' && (")[1].split('\n          )}')[0];
  assert.ok(partyOnly.includes('Players') && !partyOnly.includes('Pass timer'), 'Pass timer is not gated on party mode');
  const change = setting.match(/onChange=\{([^}]+)\}/)[1];
  assert.match(change, /setMinutes\(/);
  assert.doesNotMatch(change, /configure|newCard|setCard|setRound/);
  assert.match(jsx, /writeTable\(\{ mode, players, round, timer: minutes, names \}\)/);
  // The countdown lives with the active pass's actions and resets per card and pass.
  const pass = jsx.split('function showPass')[1].split('<div className="drawing-game">')[0];
  assert.match(pass, /<div className="prompt-actions">[\s\S]+minutes > 0 && <PassTimer key=\{`\$\{seed\}-\$\{index\}-\$\{minutes\}`\}/);
  // Only the start and time-up messages reach the status region; the readout is not live.
  const timer = jsx.split('function PassTimer')[1].split('export default function App')[0];
  assert.match(timer, /<span className="sr-only" role="status">\{said\}<\/span>/);
  const readout = timer.match(/<span className=\{done \? 'pass-clock[^>]*>/)?.[0];
  assert.ok(readout, 'Pass timer has a readout');
  assert.doesNotMatch(readout, /role=|aria-live/);
  // setSaid only runs on start, pause, reset and time-up, never in the per-tick update.
  assert.deepEqual(timer.match(/setSaid\(.*\);/g), [
    "setSaid('Time is up.');", "setSaid(rest ? '' : 'Time is up.');", 'setSaid(`Pass timer started, ${clockWords(from)} left.`);', "setSaid('');",
  ]);
  assert.doesNotMatch(timer, /disabled=/, 'The focused Start button never goes dead at time up');
  // The time-up pulse only exists when motion is welcome.
  const motion = css.split('@media (prefers-reduced-motion: no-preference) {')[1]?.split('\n}')[0];
  assert.match(motion, /\.pass-clock\.time-up \{ animation:/);
  assert.equal(css.match(/animation:/g).length, 1, 'No animation outside the no-preference block');
});

test('nextRound only advances in party mode', () => {
  assert.equal(nextRound('party', 3), 4);
  assert.equal(nextRound('solo', 3), 3);
  const top = parseTable(JSON.stringify({ round: Number.MAX_SAFE_INTEGER - 1 })).round;
  assert.equal(parseTable(JSON.stringify({ round: nextRound('party', top) })).round, Number.MAX_SAFE_INTEGER);
});
