import { getCollection, makeRng, passes, rollEntity, themes, wildnessLevels } from './roll.js';

export const exercises = {
  layers: { label: 'Three passes', passes },
  warmup: { label: 'Silhouette warmup', passes: passes.slice(0, 1) },
};

// 1-based artist for a pass; the starting artist rotates each round.
export function artistFor(round, passIndex, players) {
  return ((round - 1) + passIndex) % players + 1;
}

// Longest stored player name; also the name inputs' maxLength.
export const nameLimit = 24;

// The one label for the artist on a pass: their trimmed table name, or "Artist N" when blank.
export function artistLabel({ round, players, names }, passIndex) {
  const seat = artistFor(round, passIndex, players);
  return cleanName(names?.[seat - 1]) || `Artist ${seat}`;
}

// Rounds only exist in party mode; solo cards leave the party rotation alone.
export function nextRound(mode, round) {
  return mode === 'party' ? round + 1 : round;
}

export const tableDefaults = { mode: 'party', players: 3, round: 1, timer: 0, names: [] };

// A party round is a whole number from 1; shared by stored tables and history entries.
export function isRound(value) {
  return Number.isSafeInteger(value) && value > 0;
}

// Pass timer lengths in minutes; 0 means the timer is off.
export const timerMinutes = [0, 1, 2, 3, 5];

// One seat name for storage: trimmed and capped; anything but a string is blank.
function cleanName(name) {
  return typeof name === 'string' ? name.trim().slice(0, nameLimit).trim() : '';
}

// Local party table (mode, players, round, pass timer, seat names) as stored text; never part of the card link.
// Names are kept for all eight seats, so lowering the player count does not forget them.
export function parseTable(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!data || typeof data !== 'object') data = {};
  const { mode, players, round, timer, names } = data;
  return {
    mode: mode === 'party' || mode === 'solo' ? mode : tableDefaults.mode,
    players: Number.isInteger(players) && players >= 2 && players <= 8 ? players : tableDefaults.players,
    round: isRound(round) ? round : tableDefaults.round,
    timer: timerMinutes.includes(timer) ? timer : tableDefaults.timer,
    names: Array.isArray(names) ? Array.from(names.slice(0, 8), cleanName) : [...tableDefaults.names],
  };
}

export function stringifyTable({ mode, players, round, timer, names }) {
  return JSON.stringify(parseTable(JSON.stringify({ mode, players, round, timer, names })));
}

// m:ss for a countdown; partial seconds round up so 0:00 only shows once time is up.
export function clockText(ms) {
  const seconds = Math.ceil(Math.max(0, Number(ms) || 0) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// The same time in words for announcements, since screen readers stumble over "1:00".
export function clockWords(ms) {
  const seconds = Math.ceil(Math.max(0, Number(ms) || 0) / 1000);
  const unit = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const parts = [];
  if (seconds >= 60) parts.push(unit(Math.floor(seconds / 60), 'minute'));
  if (seconds % 60 || !parts.length) parts.push(unit(seconds % 60, 'second'));
  return parts.join(' ');
}

function resultFor(card, index, take) {
  const rng = makeRng(JSON.stringify([card.seed, index, take]));
  const table = getCollection(card.theme);
  return rollEntity(rng, table, card.results.slice(0, index), card.wildness);
}

export function newCard(seed, { theme = '', exercise = 'layers', wildness = 'balanced', takes = [0] } = {}) {
  const card = { seed, theme, exercise, wildness, takes: [], results: [], locked: false };
  for (const take of takes.slice(0, exercises[exercise].passes.length)) {
    card.results.push(resultFor(card, card.results.length, take));
    card.takes.push(take);
  }
  return card;
}

export function advanceCard(card) {
  const index = card.results.length;
  if (index === exercises[card.exercise].passes.length) return card;
  return {
    ...card, locked: false, takes: [...card.takes, 0],
    results: [...card.results, resultFor(card, index, 0)],
  };
}

export function rerollCurrent(card) {
  if (card.locked) return card;
  const index = card.results.length - 1;
  const take = card.takes[index] === Number.MAX_SAFE_INTEGER ? 0 : card.takes[index] + 1;
  return {
    ...card, takes: [...card.takes.slice(0, index), take],
    results: [...card.results.slice(0, index), resultFor(card, index, take)],
  };
}

export function previousRoll(card) {
  const index = card.results.length - 1;
  if (card.locked || !card.takes[index]) return card;
  const take = card.takes[index] - 1;
  return {
    ...card, takes: [...card.takes.slice(0, index), take],
    results: [...card.results.slice(0, index), resultFor(card, index, take)],
  };
}

// Party labels shared by the screen, the printed sheet and copied prompts; solo text names no artist or round.
// `results` starts at pass 1 when a party table is given, so each pass gets its own artist.
export function summaryText(results, table) {
  return results.map(({ role, word, job }, i) => {
    const text = `${role} — ${word}. ${job}`;
    return table?.mode === 'party' ? `${artistLabel(table, i)}: ${text}` : text;
  }).join(' ');
}

export function passHeading(index, total, table) {
  const heading = `Pass ${index + 1} of ${total}`;
  return table.mode === 'party' ? `${heading} · ${artistLabel(table, index)}` : heading;
}

// Pack, exercise and, when it changes the deal, wildness: shared by the options summary and the printed footer.
export function optionLabels({ theme, exercise, wildness }) {
  const labels = [themes[theme]?.label || 'All entities', exercises[exercise].label];
  if (wildness !== 'balanced' && exercises[exercise].passes.length > 1) labels.push(wildnessLevels[wildness]);
  return labels;
}

export function sheetFooter(card, { mode, round }) {
  return [...optionLabels(card), ...(mode === 'party' ? [`Round ${round}`] : []), `Seed ${card.seed}`].join(' · ');
}

export function newSeed() {
  return crypto.getRandomValues(new Uint32Array(2)).join('-');
}

export function readUrl(search) {
  const p = new URLSearchParams(search);
  const theme = Object.hasOwn(themes, p.get('theme')) ? p.get('theme') : '';
  const exercise = Object.hasOwn(exercises, p.get('exercise')) ? p.get('exercise') : 'layers';
  const wildness = Object.hasOwn(wildnessLevels, p.get('wildness')) ? p.get('wildness') : 'balanced';
  const raw = p.get('draw') || '0';
  const counts = raw.split('.');
  const valid = counts.length <= passes.length && counts.every((s) => /^\d{1,16}$/.test(s) && Number.isSafeInteger(Number(s)));
  const takes = valid ? counts.map(Number) : [0];
  return newCard(p.get('seed') || newSeed(), { theme, exercise, wildness, takes });
}

export function cardQuery({ seed, theme, exercise, wildness, takes }) {
  const p = new URLSearchParams({ seed });
  if (theme) p.set('theme', theme);
  if (exercise !== 'layers') p.set('exercise', exercise);
  if (wildness !== 'balanced') p.set('wildness', wildness);
  if (takes.length > 1 || takes[0]) p.set('draw', takes.join('.'));
  return '?' + p.toString();
}
