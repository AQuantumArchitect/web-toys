import base from './tables/base.json' with { type: 'json' };
import blocky from './tables/theme-blocky.json' with { type: 'json' };
import space from './tables/theme-space.json' with { type: 'json' };
import ocean from './tables/theme-ocean.json' with { type: 'json' };

export const baseTable = base;
export const themes = { blocky, space, ocean };
export const SHAPE_HINT = 'Draw one big silhouette. Save the details.';

// mulberry32: tiny deterministic PRNG. Accepts a number or a string seed.
export function makeRng(seed = 0) {
  let h = 1779033703 ^ String(seed).length;
  const s = String(seed);
  // Hash strings (and numbers) to a 32-bit state.
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

// Packs contribute named branches to the same kingdom tree. Every fork
// gets its own draw, independent of how many leaves sit below it.
function branches(baseTree, additions = {}) {
  return Object.fromEntries(Object.entries(baseTree).map(([kingdom, categories]) => [
    kingdom, { ...categories, ...additions[kingdom] },
  ]));
}

function collection(pack) {
  const shape = branches(base.shape, pack?.shape);
  const style = branches(base.style, pack?.style);
  const styleCounts = Object.entries(style).map(([kingdom, categories]) => [
    kingdom, Object.values(categories).reduce((n, words) => n + words.length, 0),
  ]);
  let shapes = 0;
  let pairs = 0;
  for (const [kingdom, categories] of Object.entries(shape)) {
    const count = Object.values(categories).flat().length;
    shapes += count;
    for (const [other, styles] of styleCounts) {
      if (other !== kingdom) pairs += count * styles;
    }
  }
  return { shape, style, shapes, pairs };
}

const collections = new Map([['', collection()], ...Object.entries(themes).map(
  ([id, pack]) => [id, collection(pack)],
)]);

export function getCollection(theme = '') {
  const table = collections.get(theme);
  if (!table) throw new Error('Unknown collection');
  return table;
}

export function rollShape(rng, table) {
  const kingdom = pick(rng, Object.keys(table.shape));
  const category = pick(rng, Object.keys(table.shape[kingdom]));
  const word = pick(rng, table.shape[kingdom][category]);
  return { role: 'Shape', kingdom, category, word, hint: SHAPE_HINT };
}

export function rollStyle(rng, table, shape) {
  const kingdom = pick(rng, Object.keys(table.style).filter((k) => k !== shape.kingdom));
  const category = pick(rng, Object.keys(table.style[kingdom]));
  const { word, hint } = pick(rng, table.style[kingdom][category]);
  return { role: 'Style', kingdom, category, word, hint };
}

export function rollTwist(rng) {
  const category = pick(rng, Object.keys(base.twist));
  const { word, hint } = pick(rng, base.twist[category]);
  return { role: 'Twist', kingdom: 'Gesture', category, word, hint };
}
