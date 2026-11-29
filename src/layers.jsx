import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import SiteFooter from './SiteFooter.jsx';
import { LAYER_IDS } from './toys/layers/roll.js';
import { advanceCard, newCard, newSeed, readUrl, rerollCurrent, summaryText, writeUrl } from './toys/layers/ui.js';

const THEMES = [
  ['', 'Base'],
  ['blocky', 'Blocky world'],
  ['space', 'Space'],
  ['ocean', 'Ocean'],
];
const LAYER_INFO = [
  { title: 'Outline', hint: 'Draw the big shape', color: 'bg-sky-100 border-sky-400' },
  { title: 'Mid detail', hint: 'Add surface and material', color: 'bg-amber-100 border-amber-400' },
  { title: 'Fine detail', hint: 'Add tiny accents', color: 'bg-pink-100 border-pink-400' },
];
const btn =
  'rounded-2xl px-5 py-3 text-lg font-bold shadow-sm motion-safe:active:translate-y-px';

function App() {
  const [card, setCard] = useState(() => {
    const { seed, theme } = readUrl(window.location.search);
    return newCard(seed || newSeed(), theme);
  });
  const { seed, theme, results, locked } = card;
  const step = results.length - 1;
  const complete = results.length === LAYER_IDS.length;
  const [mode, setMode] = useState('party');
  const [players, setPlayers] = useState(3);
  const [round, setRound] = useState(1);
  const [rolling, setRolling] = useState([false, false, false]);
  const [copied, setCopied] = useState(false);

  useEffect(() => writeUrl(seed, theme), [seed, theme]);

  const animate = (idxs) => {
    setRolling((r) => r.map((v, i) => v || idxs.includes(i)));
    setTimeout(() => setRolling((r) => r.map((v, i) => (idxs.includes(i) ? false : v))), 450);
  };

  const startCard = (nextTheme) => {
    setCard(newCard(newSeed(), nextTheme));
    animate([0]);
  };

  const nextLayer = () => {
    setCard(advanceCard);
    animate([step + 1]);
  };

  const changeTheme = (nextTheme) => {
    if (nextTheme !== theme) startCard(nextTheme);
  };

  const nextRound = () => {
    setRound((value) => value + 1);
    startCard(theme);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText(results));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy this:', summaryText(results));
    }
  };

  const layerCard = (i, big) => {
    const r = results[i];
    const info = LAYER_INFO[i];
    return (
      <section
        key={`${seed}:${i}`}
        aria-label={info.title}
        className={`rounded-3xl border-4 p-5 ${info.color} ${rolling[i] ? 'dice-roll' : ''}`}
      >
        <div className="flex flex-wrap items-start gap-2">
          <h2 className="text-xl font-bold">
            Layer {i + 1} of {LAYER_IDS.length} · {info.title} <span className="font-medium">· {info.hint}</span>
          </h2>
          {r.source !== 'base' && (
            <span className="text-xs rounded-full bg-white/70 px-2 py-0.5">{r.source}</span>
          )}
        </div>
        <p className={`mt-3 break-words font-extrabold capitalize leading-tight ${big ? 'text-5xl sm:text-7xl' : 'text-3xl'}`}>
          {r.item}
        </p>
        <details className="mt-2 text-sm text-stone-700">
          <summary className="w-fit cursor-pointer rounded px-1 py-2 focus-visible:outline focus-visible:outline-2">
            <span className="text-[0.65rem] font-semibold">optional</span> more
          </summary>
          <p className="mt-1 break-words"><strong>Twist:</strong> {r.modifier}</p>
          <p className="mt-1 break-words"><strong>From:</strong> {r.category}</p>
        </details>
        {i === step && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={`${btn} bg-white border-2 border-stone-300 flex-1`}
              onClick={() => { setCard(rerollCurrent); animate([i]); }}
              disabled={locked}
              aria-label={`Re-roll ${info.title}`}
            >
              🎲 Re-roll
            </button>
            <button
              type="button"
              className={`${btn} border-2 flex-1 ${locked ? 'bg-stone-800 text-white border-stone-800' : 'bg-white border-stone-300'}`}
              onClick={() => setCard((value) => ({ ...value, locked: !value.locked }))}
              aria-pressed={locked}
              aria-label={`Lock ${info.title}`}
            >
              {locked ? '🔒 Locked' : '🔓 Lock'}
            </button>
          </div>
        )}
      </section>
    );
  };

  const seg = (active) =>
    `${btn} border-2 ${active ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white border-stone-300'}`;

  return (
    <div className="layer-roll min-h-screen bg-stone-50 text-stone-900">
      <a className="skip-link" href="#layers-content">Skip to content</a>
      <main id="layers-content" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-6 space-y-5">
        <header>
          <a href="/" className="text-sm underline text-stone-600">← Toys</a>
          <h1 className="text-4xl font-extrabold tracking-tight">Layer Roll</h1>
          <p className="text-stone-600">Draw it together, one layer at a time.</p>
        </header>

        <div className="flex gap-2" role="group" aria-label="Mode">
          <button type="button" className={`${seg(mode === 'party')} flex-1`} aria-pressed={mode === 'party'} onClick={() => setMode('party')}>
            🎉 Party
          </button>
          <button type="button" className={`${seg(mode === 'solo')} flex-1`} aria-pressed={mode === 'solo'} onClick={() => setMode('solo')}>
            ✏️ Solo
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Theme">
          {THEMES.map(([id, label]) => (
            <button type="button" key={id} className={`${seg(theme === id)} text-base py-2`} aria-pressed={theme === id} onClick={() => changeTheme(id)}>
              {label}
            </button>
          ))}
        </div>

        {mode === 'party' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white border-2 border-stone-200 p-3">
            <label className="flex items-center gap-2 font-semibold">
              Players
              <select
                className="rounded-xl border-2 border-stone-300 px-3 py-2 text-lg"
                value={players}
                onChange={(e) => setPlayers(Number(e.target.value))}
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <div className="text-lg font-bold" aria-live="polite">Round {round}</div>
          </div>
        )}

        {mode === 'party' ? (
          <div aria-live="polite">{layerCard(step, true)}</div>
        ) : (
          <div className="space-y-4">{results.map((_, i) => layerCard(i, i === step))}</div>
        )}

        <button
          type="button"
          className={`${btn} w-full bg-indigo-600 text-white text-2xl py-5`}
          onClick={complete ? nextRound : nextLayer}
        >
          {complete ? 'New card' : mode === 'party' ? 'Pass the paper' : 'Reveal next layer'}
        </button>
        <div className="flex gap-2">
          <button type="button" className={`${btn} flex-1 bg-white border-2 border-stone-300`} onClick={copy}>
            {copied ? '✓ Copied' : '📋 Copy rolls'}
          </button>
        </div>
        <p className="text-sm text-stone-600">
          Copy saves all revealed rolls. The page link replays only the <b>starting outline</b>. Later layers, re-rolls, and locks aren't saved in it.
        </p>

        <section className="rounded-2xl bg-white border-2 border-stone-200 p-4">
          <h2 className="text-xl font-bold">How to play</h2>
          <ol className="mt-2 list-decimal pl-5 space-y-1">
            <li>Everyone draws the <b>outline</b> from the first roll, then passes the paper.</li>
            <li>Add <b>mid details</b> from the second roll, then pass again.</li>
            <li>Add <b>fine details</b> from the third roll. Hold them all up and share!</li>
          </ol>
        </section>
      </main>
      <section className="layer-roll-print">
        <h1 className="mb-4 text-2xl font-bold">Layer Roll</h1>
        {results.map(({ item, modifier, category }, i) => (
          <section key={LAYER_IDS[i]} className="mb-4">
            <h2 className="font-bold">{LAYER_INFO[i].title}</h2>
            <p>{item}, {modifier}</p>
            <p>From: {category}</p>
          </section>
        ))}
        {seed && <p className="text-sm">Seed: {seed}</p>}
      </section>
      <SiteFooter>
        Inspired by the layered-prompt idea in Chuck Lukacs's <i>Fantasy Genesis</i>.
      </SiteFooter>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
