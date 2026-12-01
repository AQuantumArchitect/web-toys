import test from 'node:test';
import assert from 'node:assert/strict';
import { baseTable, getCollection, makeRng, rollShape, rollStyle, rollTwist, themes } from '../src/toys/layers/roll.js';

const kingdoms = ['Creature', 'Plant', 'Element', 'Made thing', 'Structure', 'Landscape'];
const packs = ['', ...Object.keys(themes)];

test('every branch holds original drawable prompts and packs extend known kingdoms', () => {
  const shapes = new Set();
  const details = new Set();
  function unique(seen, word) {
    assert.ok(word.trim() && word === word.trim());
    assert.ok(!seen.has(word.toLowerCase()), `Duplicate: ${word}`);
    seen.add(word.toLowerCase());
  }
  function detail(entry) {
    unique(details, entry.word);
    assert.match(entry.hint, /^[A-Z].+\.$/);
    assert.ok(entry.hint.split(' ').length <= 16);
  }
  for (const data of [baseTable, ...Object.values(themes)]) {
    for (const pass of ['shape', 'style']) {
      assert.ok(Object.keys(data[pass]).length);
      for (const [kingdom, categories] of Object.entries(data[pass])) {
        assert.ok(kingdoms.includes(kingdom));
        assert.ok(Object.keys(categories).length);
        for (const [category, entries] of Object.entries(categories)) {
          assert.ok(category.trim() && Array.isArray(entries) && entries.length);
          if (data !== baseTable) assert.ok(!Object.hasOwn(baseTable[pass][kingdom], category));
          for (const entry of entries) {
            if (pass === 'shape') {
              assert.match(entry, /^[a-z]+(?: \/ [a-z]+)?$/, entry);
              for (const noun of entry.split(' / ')) unique(shapes, noun);
            } else detail(entry);
          }
        }
      }
    }
  }
  assert.deepEqual(Object.keys(baseTable.twist), ['Emotion', 'Action']);
  for (const entries of Object.values(baseTable.twist)) {
    assert.ok(entries.length);
    entries.forEach(detail);
  }
  assert.ok(getCollection().shapes >= 200);
  for (const role of ['shape', 'style']) assert.deepEqual(Object.keys(baseTable[role]), kingdoms);
  assert.ok(Object.values(baseTable.style).flatMap(Object.values).flat().length >= 100);
});

test('tables retain the kid-friendly, generic theme-pack vocabulary', () => {
  const deny = /\b(blood|gore|kill|dead|death|die|gun|bomb|drug|beer|wine|sexy|nude|naked|skull|murder|suicide|unicorn|rainbow|minecraft|enderman|creeper|zombie|steve|fantasy genesis)/i;
  for (const data of [baseTable, ...Object.values(themes)]) assert.doesNotMatch(JSON.stringify(data), deny);
});

test('pair totals count reachable ordered prompts and exclude same-kingdom styles', () => {
  for (const pack of packs) {
    const table = getCollection(pack);
    const pairs = new Set();
    const shapes = new Set();
    for (const [kingdom, categories] of Object.entries(table.shape)) {
      for (const shape of Object.values(categories).flat()) {
        shapes.add(shape);
        for (const [other, branches] of Object.entries(table.style)) {
          if (kingdom !== other) {
            for (const { word } of Object.values(branches).flat()) pairs.add(shape + '/' + word);
          }
        }
      }
    }
    assert.equal(table.pairs, pairs.size);
    assert.equal(table.shapes, shapes.size);
  }
});

test('seeds replay all passes and independent rolls can revisit a leaf', () => {
  const run = (seed, pack) => {
    const rng = makeRng(seed);
    const table = getCollection(pack);
    const shape = rollShape(rng, table);
    return [shape, rollStyle(rng, table, shape), rollTwist(rng)];
  };
  for (const pack of packs) {
    assert.deepEqual(run('aster', pack), run('aster', pack));
    assert.notDeepEqual(run('aster', pack), run('ink', pack));
  }
  const zero = () => 0;
  assert.deepEqual(rollShape(zero, getCollection()), rollShape(zero, getCollection()));
});

test('branch frequencies follow uniform conditional odds at every fork across seeded rolls', () => {
  // Check observed children against the number of draws that actually reached
  // their parent. This also exercises pack branches of substantially different sizes.
  function checkFork(counts, keys) {
    assert.deepEqual(Object.keys(counts).sort(), [...keys].sort());
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const expected = total / keys.length;
    const tolerance = 6 * Math.sqrt(expected * (1 - 1 / keys.length)) + 1;
    for (const [key, count] of Object.entries(counts)) {
      assert.ok(Math.abs(count - expected) < tolerance, `${key}: ${count} vs ${expected}`);
    }
  }
  for (const pack of packs) {
    const table = getCollection(pack);
    const forks = new Map();
    function observe(parent, child) {
      if (!forks.has(parent)) forks.set(parent, {});
      const counts = forks.get(parent);
      counts[child] = (counts[child] || 0) + 1;
    }
    for (let seed = 0; seed < 48000; seed++) {
      const rng = makeRng(seed);
      const shape = rollShape(rng, table);
      const style = rollStyle(rng, table, shape);
      assert.notEqual(shape.kingdom, style.kingdom);
      observe('Shape', shape.kingdom);
      observe('after ' + shape.kingdom, style.kingdom);
      for (const { role, kingdom, category, word } of [shape, style]) {
        observe(role + kingdom, category);
        observe(role + kingdom + category, word);
      }
    }
    checkFork(forks.get('Shape'), kingdoms);
    for (const kingdom of kingdoms) {
      checkFork(forks.get('after ' + kingdom), kingdoms.filter((k) => k !== kingdom));
      for (const role of ['Shape', 'Style']) {
        const branches = table[role.toLowerCase()][kingdom];
        checkFork(forks.get(role + kingdom), Object.keys(branches));
        for (const [category, entries] of Object.entries(branches)) {
          checkFork(forks.get(role + kingdom + category), entries.map((e) => e.word || e));
        }
      }
    }
  }
});
