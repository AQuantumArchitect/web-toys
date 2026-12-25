import test from 'node:test';
import assert from 'node:assert/strict';
import { getCollection, makeRng, passes, rollEntity, themes } from '../src/toys/layers/roll.js';

const packs = ['', ...Object.keys(themes)];

test('the shared pool contains unique plain nouns, kingdoms, visual tags and hints at every scale', () => {
  const words = new Set();
  for (const { word, kingdom, tags, hints } of getCollection().entities) {
    assert.match(word, /^[A-Z][a-z]+$/, word);
    assert.ok(!words.has(word.toLowerCase()), word);
    words.add(word.toLowerCase());
    assert.ok(kingdom.trim());
    assert.ok(tags.length >= 2);
    assert.equal(new Set(tags).size, tags.length);
    tags.forEach((tag) => assert.match(tag, /^[a-z]+$/));
    const observations = new Set();
    for (const { id } of passes) {
      assert.ok(hints[id].length >= 2 && hints[id].length <= 3);
      for (const hint of hints[id]) {
        assert.ok(hint.trim() && hint.split(' ').length <= 12);
        assert.ok(!observations.has(hint), word);
        observations.add(hint);
      }
    }
  }
});

test('tables retain the kid-friendly, generic theme-pack vocabulary', () => {
  const deny = /\b(blood|gore|kill|dead|death|die|gun|bomb|drug|beer|wine|sexy|nude|naked|skull|murder|suicide|unicorn|rainbow|minecraft|enderman|creeper|zombie|steve|fantasy genesis)/i;
  assert.doesNotMatch(JSON.stringify([getCollection().entities, themes, passes]), deny);
});

test('packs filter the shared pool by tag and count distinct reachable ordered triples', () => {
  const all = getCollection().entities;
  for (const id of packs) {
    const { entities, branches, triples } = getCollection(id);
    assert.ok(Object.keys(branches).length >= 3, id);
    if (id) {
      assert.deepEqual(entities, all.filter((e) => themes[id].tags.some((tag) => e.tags.includes(tag))));
      assert.ok(entities.length < all.length);
    }
    let count = 0;
    for (const a of entities) for (const b of entities) for (const c of entities) {
      if (new Set([a.kingdom, b.kingdom, c.kingdom]).size === 3) count++;
    }
    assert.equal(triples, count);
  }
});

test('every theme-pack kingdom offers at least two entities', () => {
  for (const id of Object.keys(themes)) {
    const { entities, branches } = getCollection(id);
    assert.ok(entities.length >= 10, `${id} has ${entities.length} entities`);
    for (const [kingdom, branch] of Object.entries(branches)) {
      const words = new Set(Object.values(branch).flat().map((e) => e.word));
      assert.ok(words.size >= 2, `${id} ${kingdom} has only ${[...words].join(', ')}`);
    }
  }
});

test('the kitchen pack reaches at least twelve entities across four kingdoms', () => {
  assert.deepEqual(themes.kitchen, { label: 'Kitchen', tags: ['kitchen'] });
  const { entities, branches } = getCollection('kitchen');
  assert.ok(entities.length >= 12, `kitchen has ${entities.length} entities`);
  assert.ok(Object.keys(branches).length >= 4, `kitchen has ${Object.keys(branches).join(', ')}`);
});

test('every kingdom in the full pool offers at least five entities', () => {
  const { entities, branches } = getCollection('');
  const kingdoms = new Set(entities.map((e) => e.kingdom));
  assert.deepEqual(Object.keys(branches), [...kingdoms]);
  for (const kingdom of kingdoms) {
    const words = new Set(entities.filter((e) => e.kingdom === kingdom).map((e) => e.word));
    assert.ok(words.size >= 5, `${kingdom} has only ${[...words].join(', ')}`);
  }
});

function run(seed, table, wildness) {
  const rng = makeRng(seed);
  const results = [];
  for (const pass of passes) results.push(rollEntity(rng, table, results, wildness));
  return results;
}

test('every entity can occupy every pass and gets its own hints for the current job', () => {
  for (const id of packs) {
    const table = getCollection(id);
    const byWord = new Map(table.entities.map((e) => [e.word, e]));
    const seen = passes.map(() => new Set());
    for (let seed = 0; seed < 3000; seed++) {
      const results = run(seed, table);
      assert.equal(new Set(results.map((r) => r.kingdom)).size, 3);
      results.forEach((r, i) => {
        seen[i].add(r.word);
        assert.equal(r.job, passes[i].job);
        assert.deepEqual(r.hints, byWord.get(r.word).hints[passes[i].id]);
      });
    }
    seen.forEach((words) => assert.deepEqual(words, new Set(byWord.keys()), id));
  }
});

test('seeds replay all passes and independent rolls can revisit an entity', () => {
  for (const id of packs) {
    const table = getCollection(id);
    assert.deepEqual(run('aster', table), run('aster', table));
    assert.notDeepEqual(run('aster', table), run('ink', table));
    assert.deepEqual(rollEntity(() => 0, table), rollEntity(() => 0, table));
  }
});

test('balanced draws have uniform conditional odds at kingdom, tag and entity forks', () => {
  function check(counts, keys) {
    for (const key of keys) assert.ok(counts.has(key), key);
    assert.equal(counts.size, keys.length);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const expected = total / keys.length;
    const tolerance = 6 * Math.sqrt(expected * (1 - 1 / keys.length)) + 1;
    for (const [key, count] of counts) {
      assert.ok(Math.abs(count - expected) < tolerance, `${key}: ${count} vs ${expected}`);
    }
  }
  for (const id of packs) {
    const table = getCollection(id);
    const kingdoms = Object.keys(table.branches);
    // Fix the earlier rolls so every measured fork has a known eligible set.
    const prior = run('paper', table);
    for (let depth = 0; depth < passes.length; depth++) {
      const previous = prior.slice(0, depth);
      const eligible = kingdoms.filter((k) => !previous.some((p) => p.kingdom === k));
      const forks = new Map();
      function observe(parent, child) {
        if (!forks.has(parent)) forks.set(parent, new Map());
        const counts = forks.get(parent);
        counts.set(child, (counts.get(child) || 0) + 1);
      }
      const rng = makeRng(id + depth);
      for (let i = 0; i < 24000; i++) {
        const { kingdom, tag, word } = rollEntity(rng, table, previous);
        observe('root', kingdom);
        observe(kingdom, tag);
        observe(kingdom + '/' + tag, word);
      }
      check(forks.get('root'), eligible);
      for (const kingdom of eligible) {
        const tags = table.branches[kingdom];
        check(forks.get(kingdom), Object.keys(tags));
        for (const [tag, entries] of Object.entries(tags)) {
          check(forks.get(kingdom + '/' + tag), entries.map((e) => e.word));
        }
      }
    }
  }
});

test('wildness biases shared tags while preserving the kingdom rule and the opening roll', () => {
  const table = getCollection();
  function overlap(previous, result) {
    return result.tags.filter((tag) => previous.some((p) => p.tags.includes(tag))).length / result.tags.length;
  }
  const totals = { echo: 0, balanced: 0, wild: 0 };
  for (let seed = 0; seed < 1200; seed++) {
    const first = rollEntity(makeRng(seed), table);
    for (const level of Object.keys(totals)) {
      const results = run(seed, table, level);
      assert.deepEqual(results[0], first);
      assert.equal(new Set(results.map((p) => p.kingdom)).size, 3);
      totals[level] += overlap([first], results[1]) + overlap(results.slice(0, 2), results[2]);
    }
  }
  assert.ok(totals.echo > totals.balanced && totals.balanced > totals.wild);
});
