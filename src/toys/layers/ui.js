import { getCollection, makeRng, rollShape, rollStyle, rollTwist, themes } from './roll.js';

export const exercises = {
  pair: ['Shape', 'Style'],
  twist: ['Shape', 'Style', 'Twist'],
  warmup: ['Shape'],
};

// 1-based artist for a pass; the starting artist rotates each round.
export function artistFor(round, passIndex, players) {
  return ((round - 1) + passIndex) % players + 1;
}

function resultFor(card, index, take) {
  const rng = makeRng(JSON.stringify([card.seed, index, take]));
  const table = getCollection(card.theme);
  if (index === 0) return rollShape(rng, table);
  if (index === 1) return rollStyle(rng, table, card.results[0]);
  return rollTwist(rng);
}

export function newCard(seed, theme = '', exercise = 'pair', takes = [0]) {
  const card = { seed, theme, exercise, takes: [], results: [], locked: false };
  for (const take of takes.slice(0, exercises[exercise].length)) {
    card.results.push(resultFor(card, card.results.length, take));
    card.takes.push(take);
  }
  return card;
}

export function advanceCard(card) {
  const index = card.results.length;
  if (index === exercises[card.exercise].length) return card;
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

export function summaryText(results) {
  return results.map(({ role, word, hint }) => `${role}: ${word}. ${hint}`).join(' ');
}

export function newSeed() {
  return crypto.getRandomValues(new Uint32Array(2)).join('-');
}

export function readUrl(search) {
  const p = new URLSearchParams(search);
  const theme = Object.hasOwn(themes, p.get('theme')) ? p.get('theme') : '';
  const exercise = Object.hasOwn(exercises, p.get('exercise')) ? p.get('exercise') : 'pair';
  const raw = p.get('draw') || '0';
  const counts = raw.split('.');
  const valid = counts.length <= 3 && counts.every((s) => /^\d{1,16}$/.test(s) && Number.isSafeInteger(Number(s)));
  const takes = valid ? counts.map(Number) : [0];
  return newCard(p.get('seed') || newSeed(), theme, exercise, takes);
}

export function cardQuery({ seed, theme, exercise, takes }) {
  const p = new URLSearchParams({ seed });
  if (theme) p.set('theme', theme);
  if (exercise !== 'pair') p.set('exercise', exercise);
  if (takes.length > 1 || takes[0]) p.set('draw', takes.join('.'));
  return '?' + p.toString();
}
