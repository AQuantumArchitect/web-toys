// Small pure helpers for the Layer Roll page (kept out of the JSX so tests can import them).
import { LAYER_IDS, makeRng, rollLayer, themes } from './roll.js';

const LABELS = ['Outline', 'Mid', 'Fine'];

export function newCard(seed, theme) {
  return {
    seed,
    theme,
    results: [rollLayer(0, makeRng(seed), { theme })],
    locked: false,
    rerolls: 0,
  };
}

export function advanceCard(card) {
  const next = card.results.length;
  if (next === LAYER_IDS.length) return card;

  const result = rollLayer(next, makeRng(`${card.seed}:${next}:0`), { theme: card.theme });
  return { ...card, results: [...card.results, result], locked: false, rerolls: 0 };
}

export function rerollCurrent(card) {
  if (card.locked) return card;

  const current = card.results.length - 1;
  const rerolls = card.rerolls + 1;
  const result = rollLayer(current, makeRng(`${card.seed}:${current}:${rerolls}`), { theme: card.theme });
  return { ...card, results: [...card.results.slice(0, current), result], rerolls };
}

/** One-line summary: "Outline: a tree, sprinting. Mid: ..." */
export function summaryText(results) {
  return results.map((r, i) => `${LABELS[i]}: ${r.item}, ${r.modifier}.`).join(' ');
}

export function newSeed() {
  return Math.random().toString(36).slice(2, 8);
}

/** Parse ?seed= and ?theme= from a location.search string. */
export function readUrl(search) {
  const p = new URLSearchParams(search);
  const theme = p.get('theme');
  return { seed: p.get('seed') || '', theme: theme && themes[theme] ? theme : '' };
}

export function writeUrl(seed, theme) {
  const p = new URLSearchParams({ seed });
  if (theme) p.set('theme', theme);
  window.history.replaceState(null, '', `?${p}`);
}
