import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './shape-then-style.css';
import SiteFooter from './SiteFooter.jsx';
import { getCollection, themes } from './toys/layers/roll.js';
import {
  advanceCard, artistFor, cardQuery, exercises, newCard, newSeed, readUrl, rerollCurrent, summaryText,
} from './toys/layers/ui.js';

const exerciseNames = { pair: 'Two passes', twist: 'Add a twist', warmup: 'Shape warmup' };
const number = new Intl.NumberFormat('en');

function PassIllustration() {
  return (
    <svg className="pass-illustration" viewBox="0 48 485 144" aria-hidden="true">
      <use href="/screens/shape-then-style.svg#outline" />
      <path d="M225 120h24m-8-7 8 7-8 7" fill="none" stroke="currentColor" strokeWidth="3" />
      <use href="/screens/shape-then-style.svg#styled" x="265" />
    </svg>
  );
}

function Prompt({ result }) {
  return (
    <>
      <p className="prompt-path">{result.kingdom} <span aria-hidden="true">/</span> {result.category}</p>
      <p className="prompt-role"><strong>{result.role}</strong> <span>{result.hint}</span></p>
      <p className="prompt-word">{result.word}</p>
    </>
  );
}

function App() {
  const [card, setCard] = useState(() => readUrl(window.location.search));
  const [mode, setMode] = useState('party');
  const [players, setPlayers] = useState(3);
  const [round, setRound] = useState(1);
  const [notice, setNotice] = useState('');
  const { seed, theme, exercise, results, locked, takes } = card;
  const passes = exercises[exercise];
  const step = results.length - 1;
  const complete = results.length === passes.length;
  const table = getCollection(theme);
  const query = cardQuery(card);

  useEffect(() => {
    window.history.replaceState(null, '', query + window.location.hash);
    setNotice('');
  }, [query]);

  function startRound() {
    setCard(newCard(newSeed(), theme, exercise));
    setRound((value) => value + 1);
  }

  function configure(nextTheme, nextExercise) {
    setCard(newCard(newSeed(), nextTheme, nextExercise));
    setRound(1);
  }

  async function copy(link) {
    const text = link ? new URL(query, window.location.href).href : summaryText(results);
    try {
      await navigator.clipboard.writeText(text);
      setNotice(link ? 'Link copied.' : 'Prompts copied.');
    } catch {
      window.prompt(link ? 'Copy this card link' : 'Copy these prompts', text);
    }
  }

  function showPass(result, index) {
    const active = index === step;
    return (
      <section className={`drawing-pass pass-${result.role.toLowerCase()}`} key={`${seed}-${index}`}
        aria-labelledby={`heading-${index}`}>
        <h2 id={`heading-${index}`} className="pass-heading">
          Pass {index + 1} of {passes.length}
          {mode === 'party' && <> · Artist {artistFor(round, index, players)}</>}
          <span className="sr-only"> · {result.role}</span>
        </h2>
        <div className="prompt-face">
          <div key={takes[index]} className="dice-roll">
            <Prompt result={result} />
          </div>
          {active && (
            <div className="prompt-actions">
              <button type="button" onClick={() => setCard(rerollCurrent)} disabled={locked}
                aria-label={`Re-roll ${result.role}`}><span aria-hidden="true">↻</span> Re-roll</button>
              <button type="button" aria-pressed={locked} aria-label={`Lock ${result.role}`}
                onClick={() => setCard((value) => ({ ...value, locked: !value.locked }))}>
                {locked ? 'Locked' : 'Lock'}
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <div className="drawing-game">
      <a className="skip-link" href="#layers-content">Skip to content</a>
      <main id="layers-content" tabIndex={-1} className="drawing-desk">
        <a className="back-link" href="/">← Toys</a>
        <header className="drawing-title">
          <h1>Shape <em>Then</em> Style</h1>
          <PassIllustration />
        </header>
        <p className="play-note">{exercise === 'warmup'
          ? 'Fill the page with one big silhouette. See how much a single outline can say.'
          : 'Draw the big shape first. Keep its outline and borrow another theme for the details.'}</p>

        <div className="table-bar">
          <div className="play-modes" role="group" aria-label="Play mode">
            {['party', 'solo'].map((id) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>{id}</button>
            ))}
          </div>
          {mode === 'party' && (
            <div className="party-settings">
              <label>Players <select value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
              </select></label>
              <span>Round {round}</span>
            </div>
          )}
        </div>

        <details className="draw-options">
          <summary>Drawing options <span>{themes[theme]?.label || 'Base'} · {exerciseNames[exercise]}</span></summary>
          <div className="option-fields">
            <label>Theme pack
              <select value={theme} onChange={(e) => configure(e.target.value, exercise)}>
                <option value="">Base</option>
                {Object.entries(themes).map(([id, pack]) => <option key={id} value={id}>{pack.label}</option>)}
              </select>
            </label>
            <label>Exercise
              <select value={exercise} onChange={(e) => configure(theme, e.target.value)}>
                {Object.entries(exerciseNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
          <p>Changing either option starts a fresh card.</p>
        </details>

        <div className="pass-stack">
          {mode === 'party' ? showPass(results[step], step) : results.map(showPass)}
        </div>
        {mode === 'party' && step > 0 &&
          <p className="keep-shape">Keep your {results[0].word} silhouette{step === 2 ? ` and its ${results[1].word.toLowerCase()} detailing` : ''}.</p>}
        <p className="sr-only" role="status" aria-atomic="true">
          Round {round}. Pass {step + 1}.{mode === 'party' ? ` Artist ${artistFor(round, step, players)}.` : ''} {summaryText([results[step]])}
        </p>

        <button type="button" className="advance motion-safe:active:translate-y-px"
          onClick={complete ? startRound : () => setCard(advanceCard)}>
          {complete ? 'New card' : mode === 'party' ? `Pass the paper to Artist ${artistFor(round, step + 1, players)} · reveal ${passes[step + 1].toLowerCase()}` : `Reveal ${passes[step + 1].toLowerCase()}`}
          <span aria-hidden="true">→</span>
        </button>
        <div className="share-bar">
          <button type="button" onClick={() => copy(true)}>Copy card link</button>
          <button type="button" onClick={() => copy(false)}>Copy prompts</button>
          <button type="button" onClick={() => window.print()}>Print</button>
          <span role="status">{notice}</span>
        </div>
        <details className="pair-count">
          <summary>{exercise === 'warmup' ? `1 of ${number.format(table.shapes)} possible shapes` : `1 of ${number.format(table.pairs)} possible shape–style pairings`}</summary>
          <p>Roll a kingdom, a category within it, then a word. Each choice at a fork has equal odds.
            {exercise !== 'warmup' && ' Style draws from the five other kingdoms.'} Re-rolls can repeat.</p>
        </details>
      </main>
      <section className="drawing-print" aria-label="Printable prompt sheet">
        <h1>Shape Then Style</h1>
        {results.map((result, i) => <section key={result.role}>
          <h2>Pass {i + 1} of {passes.length}</h2><Prompt result={result} />
        </section>)}
        <p>{themes[theme]?.label || 'Base'} · {exerciseNames[exercise]} · Seed {seed}</p>
        <p>Replay {query}</p>
      </section>
      <SiteFooter />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
