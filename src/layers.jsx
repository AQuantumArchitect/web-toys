import React, { useEffect, useRef, useState } from 'react';
import SiteFooter from './SiteFooter.jsx';
import { getCollection, themes, wildnessLevels } from './toys/layers/roll.js';
import {
  advanceCard, artistLabel, cardQuery, clockText, clockWords, exercises, isRound, nameLimit, newCard, newSeed, nextRound,
  parseTable, passHeading, previousRoll, readUrl, rerollCurrent, sheetFooter, stringifyTable, summaryText, timerMinutes,
} from './toys/layers/ui.js';

// Absolute card URL; falls back to path + query where location has no href (SSR tests).
function replayLink(query) {
  const { href, pathname = '' } = window.location;
  try {
    return new URL(query, href).href;
  } catch {
    return `${pathname}${query}`;
  }
}

const TABLE_KEY = 'shape-then-style:table';

// sessionStorage can be missing (SSR tests) or throw (blocked storage); both mean defaults.
function readTable() {
  let text = null;
  try { text = window.sessionStorage.getItem(TABLE_KEY); } catch { /* defaults */ }
  return parseTable(text);
}

function writeTable(table) {
  try { window.sessionStorage.setItem(TABLE_KEY, stringifyTable(table)); } catch { /* not persisted */ }
}

const number = new Intl.NumberFormat('en');

function PassIllustration() {
  return (
    <svg className="pass-illustration" viewBox="0 48 734 144" aria-hidden="true">
      <use href="/screens/shape-then-style.svg#outline" />
      <use href="/screens/shape-then-style.svg#structured" x="258" />
      <use href="/screens/shape-then-style.svg#detailed" x="516" />
    </svg>
  );
}

function Prompt({ result, printing = false }) {
  const hints = result.hints.join(' · ');
  return (
    <>
      <p className="prompt-path"><strong>{result.kingdom}</strong> · {result.tags.join(' · ')}</p>
      <p className="prompt-role"><strong>{result.role}</strong> <span>{result.job}</span></p>
      <p className="prompt-word">{result.word}</p>
      {printing ? <p className="print-hints">{hints}</p> : (
        <details className="feature-hints">
          <summary>Feature hints<span className="sr-only"> for {result.word}</span></summary>
          <p>{hints}</p>
        </details>
      )}
    </>
  );
}

// Countdown for the active pass. The parent keys it by card and pass, so a new pass starts fresh;
// re-rolls and locks never remount it. The readout ticks silently; the status line only speaks
// when the timer starts and when time is up.
function PassTimer({ minutes, role }) {
  const [left, setLeft] = useState(minutes * 60000);
  const [endsAt, setEndsAt] = useState(null);
  const [said, setSaid] = useState('');
  const running = endsAt !== null;
  const done = left === 0;

  useEffect(() => {
    if (endsAt === null) return undefined;
    const tick = () => {
      const rest = Math.max(0, endsAt - Date.now());
      setLeft(rest);
      if (!rest) {
        setEndsAt(null);
        setSaid('Time is up.');
      }
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  function toggle() {
    if (running) {
      // A throttled background tab can miss the last tick; pausing then still announces time up.
      const rest = Math.max(0, endsAt - Date.now());
      setLeft(rest);
      setEndsAt(null);
      setSaid(rest ? '' : 'Time is up.');
    } else {
      // Once time is up, Start runs the full time again, so the focused button never goes dead.
      const from = done ? minutes * 60000 : left;
      setLeft(from);
      setEndsAt(Date.now() + from);
      setSaid(`Pass timer started, ${clockWords(from)} left.`);
    }
  }

  function reset() {
    setEndsAt(null);
    setLeft(minutes * 60000);
    setSaid('');
  }

  return (
    <span className="pass-timer">
      <button type="button" onClick={toggle}
        aria-label={`${running ? 'Pause' : 'Start'} pass timer for ${role}`}>{running ? 'Pause' : 'Start'}</button>
      <span className={done ? 'pass-clock time-up' : 'pass-clock'}>{done ? 'Time is up' : clockText(left)}</span>
      <button type="button" onClick={reset} aria-label={`Reset pass timer for ${role}`}>Reset</button>
      <span className="sr-only" role="status">{said}</span>
    </span>
  );
}

export default function App() {
  const [card, setCard] = useState(() => readUrl(window.location.search));
  const [saved] = useState(readTable);
  const [mode, setMode] = useState(saved.mode);
  const [players, setPlayers] = useState(saved.players);
  // A history entry remembers the round its card was dealt in (e.g. Back from another page).
  const [round, setRound] = useState(() => {
    const dealt = window.history.state?.round;
    return isRound(dealt) ? dealt : saved.round;
  });
  const [minutes, setMinutes] = useState(saved.timer);
  // Seat names as entered; storage trims them, and artistLabel falls back to "Artist N" when blank.
  const [names, setNames] = useState(saved.names);
  const [notice, setNotice] = useState('');
  const partyTable = { mode, players, round, names };
  const { seed, theme, exercise, wildness, results, locked, takes } = card;
  const passes = exercises[exercise].passes;
  const step = results.length - 1;
  const complete = results.length === passes.length;
  const table = getCollection(theme);
  const query = cardQuery(card);
  const timer = useRef(null);
  const clearTimer = () => { clearTimeout(timer.current); timer.current = null; };
  useEffect(() => clearTimer, []);

  useEffect(() => writeTable({ mode, players, round, timer: minutes, names }), [mode, players, round, minutes, names]);

  // A freshly dealt card gets its own history entry; reveals, re-rolls and locks edit the current one.
  const pushNext = useRef(false);
  const shown = useRef({ query, round });
  useEffect(() => {
    const url = query + window.location.hash;
    if (pushNext.current) window.history.pushState({ round }, '', url);
    else window.history.replaceState({ round }, '', url);
    pushNext.current = false;
    shown.current = { query, round };
    clearTimer();
    setNotice('');
  }, [query, round]);

  // Back and Forward restore the card from the URL and the round it was dealt in.
  useEffect(() => {
    function restore() {
      const next = readUrl(window.location.search);
      const dealt = window.history.state?.round;
      if (isRound(dealt)) setRound(dealt);
      // Fragment links (the skip link) add entries without a round; they belong to the card on show.
      else if (cardQuery(next) === shown.current.query) window.history.replaceState({ round: shown.current.round }, '', window.location.href);
      setCard((current) => (cardQuery(current) === cardQuery(next) ? current : next));
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function startRound() {
    configure({});
    setRound((value) => nextRound(mode, value));
  }

  function nameSeat(seat, name) {
    setNames((list) => ((list[seat] ?? '') === name ? list
      : Array.from({ length: Math.max(list.length, seat + 1) }, (_, i) => (i === seat ? name : list[i] ?? ''))));
  }

  function configure(change) {
    pushNext.current = true;
    setCard(newCard(newSeed(), { theme, exercise, wildness, ...change }));
  }

  async function copy(link) {
    const text = link ? replayLink(query) : summaryText(results, partyTable);
    clearTimer();
    setNotice('');
    try {
      await navigator.clipboard.writeText(text);
      setNotice(link ? 'Link copied.' : 'Prompts copied.');
      timer.current = setTimeout(() => setNotice(''), 2000);
    } catch {
      window.prompt(link ? 'Copy this card link' : 'Copy these prompts', text);
    }
  }

  function showPass(result, index) {
    const active = index === step;
    return (
      <section className={`drawing-pass pass-${result.id}`} key={`${seed}-${index}`}
        aria-labelledby={`heading-${index}`}>
        <h2 id={`heading-${index}`} className="pass-heading">
          {passHeading(index, passes.length, partyTable)}
          <span className="sr-only"> · {result.role}</span>
        </h2>
        <div className="prompt-face">
          <div key={takes[index]} className="dice-roll">
            <Prompt result={result} />
          </div>
          {active && (
            <div className="prompt-actions">
              <button type="button" onClick={() => setCard(previousRoll)} disabled={locked || !takes[index]}
                aria-label={`Previous roll ${result.role}`}><span aria-hidden="true">↺</span> Previous roll</button>
              <button type="button" onClick={() => setCard(rerollCurrent)} disabled={locked}
                aria-label={`Re-roll ${result.role}`}><span aria-hidden="true">↻</span> Re-roll</button>
              <button type="button" aria-pressed={locked} aria-label={`Lock ${result.role}`}
                onClick={() => setCard((value) => ({ ...value, locked: !value.locked }))}>
                {locked ? 'Locked' : 'Lock'}
              </button>
              {minutes > 0 && <PassTimer key={`${seed}-${index}-${minutes}`} minutes={minutes} role={result.role} />}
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
          : 'Roll three things to make one drawing. Borrow the outline from the first, the structure from the second, and the little details from the third.'}</p>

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
              <details className="party-names">
                <summary>Names</summary>
                <div className="name-fields">
                  {/* A name is applied when its field loses focus, so the live status does not re-announce every keystroke. */}
                  {Array.from({ length: players }, (_, i) => (
                    <label key={i}>Artist {i + 1}<span className="sr-only"> name</span> <input type="text" defaultValue={names[i] ?? ''}
                      maxLength={nameLimit} autoComplete="off" spellCheck={false}
                      onBlur={(e) => nameSeat(i, e.target.value)} /></label>
                  ))}
                </div>
              </details>
            </div>
          )}
          <label className="timer-setting">Pass timer <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {timerMinutes.map((n) => <option key={n} value={n}>{n ? `${n} min` : 'Off'}</option>)}
          </select></label>
        </div>

        <details className="draw-options">
          <summary>Drawing options <span>{themes[theme]?.label || 'All entities'} · {exercises[exercise].label}</span></summary>
          <div className="option-fields">
            <label>Theme pack
              <select value={theme} onChange={(e) => configure({ theme: e.target.value })}>
                <option value="">All entities</option>
                {Object.entries(themes).map(([id, pack]) => <option key={id} value={id}>{pack.label}</option>)}
              </select>
            </label>
            <label>Exercise
              <select value={exercise} onChange={(e) => configure({ exercise: e.target.value })}>
                {Object.entries(exercises).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label>Wildness
              <select value={wildness} disabled={passes.length === 1} onChange={(e) => configure({ wildness: e.target.value })}>
                {Object.entries(wildnessLevels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
          <p>Changing an option starts a fresh card.</p>
        </details>

        <div className="pass-stack">
          {mode === 'party' ? showPass(results[step], step) : results.map(showPass)}
        </div>
        {mode === 'party' && step > 0 &&
          <p className="keep-shape">Build on your {results[0].word.toLowerCase()} outline{step === 2 ? ` and ${results[1].word.toLowerCase()} structure` : ''}.</p>}
        <p className="sr-only" role="status" aria-atomic="true">
          {mode === 'party' ? `Round ${round}. ` : ''}Pass {step + 1}.{mode === 'party' ? ` ${artistLabel(partyTable, step)}.` : ''} {summaryText([results[step]])}
        </p>

        {mode === 'party' && complete && passes.length > 1 &&
          <ol className="card-recap" aria-label="Card recap">
            {results.map((result, i) => <li key={result.role}>Pass {i + 1} · {artistLabel(partyTable, i)} · {result.role} — <strong>{result.word}</strong></li>)}
          </ol>}

        <button type="button" className="advance motion-safe:active:translate-y-px"
          onClick={complete ? startRound : () => setCard(advanceCard)}>
          {complete ? 'New card' : mode === 'party' ? `Pass the paper to ${artistLabel(partyTable, step + 1)} · reveal ${passes[step + 1].role.toLowerCase()}` : `Reveal ${passes[step + 1].role.toLowerCase()}`}
          <span aria-hidden="true">→</span>
        </button>
        <div className="share-bar">
          <button type="button" onClick={() => copy(true)}>Copy card link</button>
          <button type="button" onClick={() => copy(false)}>Copy prompts</button>
          <button type="button" onClick={() => window.print()}>Print</button>
          <span role="status">{notice}</span>
        </div>
        <details className="roll-count">
          <summary>{passes.length === 1 ? `${number.format(table.entities.length)} possible silhouettes` : `${number.format(table.triples)} possible three-pass cards`}</summary>
          <p>Each pass draws from a new kingdom. Balanced rolls give equal odds to each available kingdom,
            then each tag in it, then each entity with that tag. Re-rolls can repeat.</p>
          {passes.length > 1 && <p>Similar tags and Distant tags try three draws for each later pass and keep
            the one that shares the most or fewest tags by proportion.</p>}
        </details>
      </main>
      <section className="drawing-print" aria-label="Printable prompt sheet">
        <h1>Shape Then Style</h1>
        {results.map((result, i) => <section key={result.role}>
          <h2>{passHeading(i, passes.length, partyTable)}</h2><Prompt result={result} printing />
        </section>)}
        <p>{sheetFooter(themes[theme]?.label || 'All entities', exercises[exercise].label, seed, partyTable)}</p>
        <p>Replay {replayLink(query)}</p>
      </section>
      <SiteFooter />
    </div>
  );
}
