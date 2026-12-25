import entities from './tables/entities.json' with { type: 'json' };

// Packs select from the same entity pool as the unfiltered game.
export const themes = {
  blocky: { label: 'Blocky world', tags: ['stepped', 'faceted', 'stacked', 'tiled'] },
  space: { label: 'Space', tags: ['orbital', 'astronomy'] },
  ocean: { label: 'Ocean', tags: ['marine'] },
  kitchen: { label: 'Kitchen', tags: ['kitchen'] },
};

export const passes = [
  { id: 'overall', role: 'Overarching', job: 'Borrow its silhouette.' },
  { id: 'mid', role: 'Mid detail', job: 'Borrow its structure or skin.' },
  { id: 'fine', role: 'Fine detail', job: 'Borrow its little details.' },
];

export const wildnessLevels = { balanced: 'Balanced', echo: 'Similar tags', wild: 'Distant tags' };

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

function collection(pool) {
  const branches = {};
  const sizes = {};
  for (const entity of pool) {
    const { kingdom, tags } = entity;
    sizes[kingdom] = (sizes[kingdom] || 0) + 1;
    const branch = branches[kingdom] ??= {};
    for (const tag of tags) (branch[tag] ??= []).push(entity);
  }
  // Add each new kingdom in any of the three positions in an ordered triple.
  let singles = 0;
  let pairs = 0;
  let triples = 0;
  for (const size of Object.values(sizes)) {
    triples += 3 * size * pairs;
    pairs += 2 * size * singles;
    singles += size;
  }
  return { entities: pool, branches, triples };
}

const collections = new Map([['', collection(entities)]]);
for (const [id, theme] of Object.entries(themes)) {
  collections.set(id, collection(entities.filter((e) => e.tags.some((tag) => theme.tags.includes(tag)))));
}

export function getCollection(theme = '') {
  const table = collections.get(theme);
  if (!table) throw new Error('Unknown collection');
  return table;
}

// The default draw is uniform at each fork. An entity can be reached through
// any of its tags, so equal branches need not give every word the same odds.
export function rollEntity(rng, table, previous = [], wildness = 'balanced') {
  const kingdoms = Object.keys(table.branches).filter((k) => !previous.some((p) => p.kingdom === k));
  function draw() {
    const kingdom = pick(rng, kingdoms);
    const branch = table.branches[kingdom];
    const tag = pick(rng, Object.keys(branch));
    return { entity: pick(rng, branch[tag]), tag };
  }
  let choice = draw();
  if (previous.length && wildness !== 'balanced') {
    const seen = new Set(previous.flatMap((p) => p.tags));
    const overlap = ({ entity }) => entity.tags.filter((tag) => seen.has(tag)).length / entity.tags.length;
    for (let i = 0; i < 2; i++) {
      const candidate = draw();
      if (wildness === 'wild' ? overlap(candidate) < overlap(choice) : overlap(candidate) > overlap(choice)) {
        choice = candidate;
      }
    }
  }
  const pass = passes[previous.length];
  const { word, kingdom, tags, hints } = choice.entity;
  return { ...pass, word, kingdom, tags, tag: choice.tag, hints: hints[pass.id] };
}
