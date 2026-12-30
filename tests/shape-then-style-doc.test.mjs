import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCollection, wildnessLevels } from '../src/toys/layers/roll.js';
import { advanceCard, exercises, readUrl, sheetFooter, summaryText, timerMinutes } from '../src/toys/layers/ui.js';

const doc = readFileSync(new URL('../docs/shape-then-style.md', import.meta.url), 'utf8');
const seed = '?seed=113436';

test('Pass timer lists every timerMinutes option in order', () => {
  const list = doc.match(/\*\*Pass timer\*\* \(([^)]+) min\)/)?.[1];
  const expected = timerMinutes.map((minutes) => minutes === 0 ? 'Off' : String(minutes));
  assert.deepEqual(list?.split(/,\s*|\s+or\s+/), expected, 'Pass timer (Off, … min) vs timerMinutes');
});

test('wildness and exercise labels appear in bold', () => {
  for (const [id, label] of Object.entries(wildnessLevels)) {
    assert.ok(doc.includes(`**${label}**`), `**${label}** vs wildnessLevels.${id}`);
  }
  for (const [id, { label }] of Object.entries(exercises)) {
    assert.ok(doc.includes(`**${label}**`), `**${label}** vs exercises.${id}.label`);
  }
});

test('Copy prompts shows the first party pass', () => {
  const example = doc.match(/copied text reads `([^`]+)`/)?.[1];
  const table = { mode: 'party', players: 3, round: 1 };
  assert.equal(example, summaryText(readUrl(seed).results, table),
    `Copy prompts example vs summaryText for readUrl('${seed}'), round 1`);
});

test('Print footer example names a non-Balanced wildness', () => {
  const example = doc.match(/printed footer reads `([^`]+)`/)?.[1];
  const query = `${seed}&theme=kitchen&wildness=echo`;
  assert.equal(example, sheetFooter(readUrl(query), { mode: 'solo' }), `Print footer example vs sheetFooter for readUrl('${query}'), solo`);
});

function words(list) {
  return list.toLowerCase().split(/,\s*(?:and\s+)?|\s+and\s+/);
}

test('Ocean and Kitchen examples belong to their packs', () => {
  for (const [id, pattern] of [
    ['ocean', /Ocean selects [^.]*?across kingdoms to ([^.]+)\./],
    ['kitchen', /Kitchen selects [^.]*?such as ([^.]+)\./],
  ]) {
    const examples = doc.match(pattern)?.[1];
    const message = `${id} examples vs getCollection('${id}').entities`;
    assert.ok(examples, message);
    const entities = getCollection(id).entities.map(({ word }) => word.toLowerCase());
    for (const example of words(examples)) {
      assert.ok(entities.some((word) => example === word || example === word + 's'),
        `${message}: ${example}`);
    }
  }
});

test('the illustrated seed link rolls the named words in order', () => {
  const link = doc.match(/`\/shape-then-style\/(\?seed=\d+)` to play the illustrated ([^.]+?) card/);
  assert.equal(link?.[1], seed, `Illustrated seed link vs readUrl('${seed}')`);
  const card = advanceCard(advanceCard(readUrl(link[1])));
  assert.deepEqual(words(link[2]), card.results.map(({ word }) => word.toLowerCase()),
    `Illustrated card words vs advanceCard results for readUrl('${seed}')`);
});
