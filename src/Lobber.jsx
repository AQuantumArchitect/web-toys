import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { computeLobber } from './toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, SAFETY_BANDS } from './toys/trebuchet/constants.js';
import { NOTICE, TEST_IDEAS, MODES, LEVEL_TEXT, atDefaults, bandValueText, baselineText, clearZoneText, commitDraft, draftNote, energyBudget, detailRows, energyText, fmt, fromQuery, heuristicsNote, marginText, rangeText, setupRows, shownSpecs, shownValue, sliderSpec, releaseHint, stepValue, summaryLine, TEST_LOG_RUNS, testLog, toMetric, toQuery, typingValue, unitFor, warningText } from './toys/trebuchet/ui.js';
import Diagram from './toys/trebuchet/Diagram.jsx';
import SweepChart from './toys/trebuchet/SweepChart.jsx';
import SiteFooter from './SiteFooter.jsx';

const LEVEL_STYLE = {
  safe: 'bg-green-100 border-green-600 text-green-900',
  caution: 'bg-amber-100 border-amber-600 text-amber-900',
  danger: 'bg-red-100 border-red-700 text-red-900',
  unknown: 'bg-stone-100 border-stone-500 text-stone-800',
};
const LEVEL_ICON = { safe: '✓', caution: '!', danger: '✕', unknown: '?' };
const warningLine = (w, system) => `${w.level === 'danger' ? 'DANGER: ' : 'CAUTION: '}${warningText(w, system)}`;

// Absolute share URL for this state; falls back to path + query where location has no href (SSR tests).
function shareUrl(params, system) {
  const q = toQuery(params, system);
  const { href, pathname = '' } = window.location;
  const path = `${pathname}${q ? `?${q}` : ''}`;
  try {
    return new URL(path, href).href;
  } catch {
    return path;
  }
}

// Print-only sheet; index.css shows it in print, followed by the on-screen diagram.
// The hidden attribute (not just CSS) keeps it out of main's space-y spacing on screen.
function PrintSheet({ r, params, system, summary }) {
  return (
    <section className="lobber-print" hidden aria-label="Printable setup sheet" data-testid="print-sheet">
      <h1>Kid Lobber</h1>
      <p>hammock-trebuchet physics</p>
      <p className="lobber-print-notice"><strong>{NOTICE.lead}</strong> {NOTICE.rules}</p>
      <table>
        <caption>Setup</caption>
        <tbody>
          {setupRows(params, system).map((row) => (
            <tr key={row.key}><th scope="row">{row.label}</th><td>{row.text}</td></tr>
          ))}
        </tbody>
      </table>
      <p><strong>{summary}</strong></p>
      <p>Overall: {LEVEL_ICON[r.overall]} {LEVEL_TEXT[r.overall]}</p>
      <table>
        <caption>Safety readouts</caption>
        <tbody>
          {Object.entries(r.bands).map(([metric, band]) => (
            <tr key={metric}>
              <th scope="row">{SAFETY_BANDS[metric].label}</th>
              <td>{bandValueText(metric, band, system)}</td>
              <td>{LEVEL_ICON[band.level]} {LEVEL_TEXT[band.level]}</td>
              <td>{marginText(metric, band, system)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.warnings.length > 0 && (
        <div>
          <h2>Design warnings</h2>
          <ul>{r.warnings.map((w) => <li key={w.code}>{warningLine(w, system)}</li>)}</ul>
        </div>
      )}
      <p>{clearZoneText(r, system)}</p>
      <p>Share link: {shareUrl(params, system)}</p>
      <TestLog r={r} system={system} />
    </section>
  );
}

// Write-in table for sandbag runs: the predicted row, then blank rows to fill in by hand.
function TestLog({ r, system }) {
  const { headers, predicted } = testLog(r, system);
  const blank = headers.slice(1).map(() => '');
  return (
    <table className="lobber-print-log">
      <caption>Sandbag test log</caption>
      <thead>
        <tr>{headers.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
      </thead>
      <tbody>
        <tr className="lobber-print-predicted">
          <th scope="row">{predicted[0]}</th>
          {predicted.slice(1).map((text, i) => <td key={i}>{text}</td>)}
        </tr>
        {Array.from({ length: TEST_LOG_RUNS }, (_, run) => (
          <tr key={run} className="lobber-print-run">
            <th scope="row">{run + 1}</th>
            {blank.map((text, i) => <td key={i}>{text}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Field({ spec, value, system, onChange, extraHint }) {
  const [unit] = unitFor(spec.kind, system);
  const shown = shownValue(value, spec, system);
  const slider = sliderSpec(spec, system);
  const [draft, setDraft] = useState(String(shown));
  const editing = useRef(false);
  const base = useRef(value); // value when focused, restored if its shown number is typed back in
  // Resync from outside changes (slider, Reset, units, URL), never mid-edit.
  useEffect(() => { if (!editing.current) setDraft(String(shown)); }, [shown]);
  const id = `f-${spec.key}`;
  const hintId = `${id}-range`;
  const extraId = `${id}-reach`;
  const noteId = `${id}-note`;
  // Out-of-range drafts do not commit while typing; say so instead of showing a number the readouts ignore.
  const note = draftNote(draft, value, spec, system);
  const describedBy = [hintId, extraHint && extraId, note && noteId].filter(Boolean).join(' ');
  // Only a real edit commits; an untouched draft would drift through rounding.
  const commit = () => {
    const v = commitDraft(draft, value, spec, system);
    if (v === null) return setDraft(String(shown));
    onChange(v);
    setDraft(String(shownValue(v, spec, system)));
  };
  // Arrow keys step the committed value on the slider grid (step="any" would step by 1), dropping any draft.
  const nudge = (direction) => {
    const v = stepValue(value, spec, system, direction);
    if (v !== value) onChange(v);
    setDraft(String(shownValue(v, spec, system)));
  };
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{spec.label}</label>
      <div className="flex items-center gap-2">
        <input type="range" aria-label={`${spec.label} slider`} aria-valuetext={fmt(value, spec.kind, system)} className="flex-1 min-w-0" min={slider.min} max={slider.max} step={slider.step} value={shown}
          onChange={(e) => onChange(Math.min(spec.max, Math.max(spec.min, toMetric(Number(e.target.value), spec.kind, system))))} />
        <input id={id} type="number" step="any" inputMode="decimal" aria-describedby={describedBy} aria-invalid={note ? 'true' : undefined} className="w-24 border border-stone-400 rounded px-2 py-1 text-right" value={draft}
          onFocus={() => { editing.current = true; base.current = value; }}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = typingValue(e.target.value, value, base.current, spec, system);
            if (v !== null) onChange(v);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1); }
          }}
          onBlur={() => { editing.current = false; commit(); }} />
        <span className="w-8 text-sm text-stone-600">{unit}</span>
      </div>
      <p id={hintId} className="text-xs text-stone-600">{rangeText(spec, system)}</p>
      {extraHint && <p id={extraId} className="text-xs text-stone-600">{extraHint}</p>}
      {note && <p id={noteId} className="text-xs font-medium text-red-800">{note}</p>}
    </div>
  );
}

function EnergyBar({ r }) {
  const budget = energyBudget(r);
  const text = energyText(budget, r.energy.efficiency, r.energy.potential);
  return (
    <section aria-label="Energy budget" data-testid="energy-budget" className="space-y-1">
      <h2 className="text-sm font-medium">Energy budget</h2>
      {budget && (
        <div role="img" aria-label={text} className="flex h-4 w-full overflow-hidden rounded border border-stone-400">
          <div className="bg-stone-800" style={{ width: `${budget.segments[0].fraction * 100}%` }} />
          <div className="bg-stone-300" style={{ width: `${budget.segments[1].fraction * 100}%` }} />
        </div>
      )}
      <p className="text-sm text-stone-700 break-words">{text}</p>
    </section>
  );
}

export default function Lobber() {
  const [{ params, system }, setState] = useState(() => fromQuery(window.location.search));
  const r = useMemo(() => computeLobber(params), [params]);
  // Pinned params for what-if comparisons. Component state only: never in the URL or storage.
  const [baseline, setBaseline] = useState(null);
  const base = useMemo(() => (baseline ? computeLobber(baseline) : null), [baseline]);

  useEffect(() => {
    const q = toQuery(params, system);
    window.history.replaceState(null, '', q ? `?${q}` : window.location.pathname);
  }, [params, system]);

  const set = (key, v) => setState((s) => ({ ...s, params: { ...s.params, [key]: v } }));
  // One-step undo for Reset, in component state only (the URL uses replaceState, so Back can't help).
  // It is offered only while the exact params object Reset set is still showing: any other params
  // change (slider, number field, mode) drops it, a units change keeps it, a reload forgets it.
  const [undo, setUndo] = useState(null);
  const canUndo = undo !== null && undo.reset === params;
  const resetRef = useRef(null);
  const reset = () => {
    if (atDefaults(params)) return; // nothing to reset, so no undo (and an existing offer survives a double click)
    const fresh = { ...DEFAULT_PARAMS };
    setUndo({ prev: params, reset: fresh });
    setState((s) => ({ ...s, params: fresh }));
  };
  const undoReset = () => {
    setState((s) => ({ ...s, params: undo.prev }));
    setUndo(null);
    resetRef.current.focus(); // the Undo button is about to unmount
  };
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  const clearTimer = () => { clearTimeout(timer.current); timer.current = null; };
  useEffect(() => clearTimer, []);
  useEffect(() => { clearTimer(); setCopied(false); }, [params, system]);
  const [announcement, setAnnouncement] = useState('');
  const summary = summaryLine(r, system);
  const overallText = LEVEL_TEXT[r.overall];
  useEffect(() => {
    const t = setTimeout(() => setAnnouncement(`${summary}. Overall ${overallText}.`), 500);
    return () => clearTimeout(t);
  }, [summary, overallText]);
  // Compact bar for small screens: only once the main summary has scrolled away.
  const summaryRef = useRef(null);
  const barRef = useRef(null);
  const [summaryVisible, setSummaryVisible] = useState(true);
  const [barHeight, setBarHeight] = useState(0);
  useEffect(() => {
    const el = summaryRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => setSummaryVisible(entries[entries.length - 1].isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const showBar = !summaryVisible;
  // Reserve the bar's height so it never covers a focused field or the footer.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      const el = barRef.current;
      const h = showBar && el ? Math.ceil(el.getBoundingClientRect().height) : 0;
      setBarHeight(h);
      root.style.scrollPaddingBottom = h ? `${h + 8}px` : '';
    };
    measure();
    // Re-measure when the bar's rendered size changes (rotation, resize, zoom, crossing lg).
    const bar = barRef.current;
    let ro = null;
    if (showBar && bar && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(bar);
    }
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
      root.style.scrollPaddingBottom = '';
    };
  }, [showBar, summary, overallText]);
  const share = async () => {
    clearTimer();
    setCopied(false);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this Kid Lobber link', window.location.href);
    }
  };

  return (
    <div className="lobber-page min-h-screen bg-stone-50 text-stone-900" style={barHeight ? { paddingBottom: barHeight } : undefined}>
      <a className="skip-link" href="#lobber-content">Skip to content</a>
      <main id="lobber-content" tabIndex={-1} className="max-w-5xl mx-auto px-4 py-4 space-y-4">
        <PrintSheet r={r} params={params} system={system} summary={summary} />
        <header className="flex items-baseline justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold">Kid Lobber</h1>
            <p className="text-stone-600 text-sm">hammock-trebuchet physics</p>
          </div>
          <a href="/" className="underline text-stone-700 text-sm">← Back to Toys</a>
        </header>

        <section aria-label="Safety notice" className="border-2 border-amber-600 bg-amber-50 rounded p-3 text-sm space-y-1">
          <p><strong>{NOTICE.lead}</strong> {NOTICE.rules}</p>
          <p className="text-stone-700">{NOTICE.origin}</p>
        </section>

        <section ref={summaryRef} className={`border-2 rounded p-3 ${LEVEL_STYLE[r.overall]}`}>
          <p className="text-lg font-semibold" data-testid="summary">{summary}</p>
          <p className="text-sm">Overall: {LEVEL_ICON[r.overall]} {LEVEL_TEXT[r.overall]}. “Peak g” is what a rider feels at the bottom of the swing (centripetal + 1 g of gravity).</p>
          {base && <p className="text-sm" data-testid="baseline-summary">Pinned: {summaryLine(base, system)}</p>}
        </section>
        <p className="sr-only" role="status" aria-atomic="true" data-testid="summary-status">{announcement}</p>

        <div className="lobber-grid grid gap-4 lg:grid-cols-2">
          <div className="lobber-results space-y-4">
            <section aria-label="Safety readouts" className="grid gap-2">
              {Object.entries(r.bands).map(([metric, band]) => {
                const b = SAFETY_BANDS[metric];
                const val = bandValueText(metric, band, system);
                return (
                  <div key={metric} className={`border-2 rounded p-2 ${LEVEL_STYLE[band.level]}`}>
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="font-medium">{b.label}</span>
                      <span className="font-bold text-lg">{val} · {LEVEL_ICON[band.level]} {LEVEL_TEXT[band.level]}</span>
                    </div>
                    <p className="text-sm">{marginText(metric, band, system)}</p>
                    {base && <p className="text-sm italic" data-testid={`baseline-${metric}`}>{baselineText(metric, band, base.bands[metric], system)}</p>}
                  </div>
                );
              })}
            </section>

            {r.warnings.length > 0 && (
              <section aria-label="Design warnings" className="border-2 border-red-700 bg-red-50 rounded p-3">
                <h2 className="font-semibold">🔧 Design warnings</h2>
                <ul className="list-disc pl-5 text-sm space-y-1">
                  {r.warnings.map((w) => <li key={w.code}>{warningLine(w, system)}</li>)}
                </ul>
              </section>
            )}

            <div className="lobber-diagram space-y-4">
              <Diagram r={r} system={system} />
            </div>
            <EnergyBar r={r} />
            <SweepChart params={params} system={system} />
            <details className="border border-stone-300 rounded p-2 text-sm" data-testid="model-details">
              <summary className="cursor-pointer font-medium rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800">Model details</summary>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                {detailRows(r, system).map((row) => (
                  <React.Fragment key={row.label}>
                    <dt className="text-stone-700 break-words min-w-0">{row.label}</dt>
                    <dd className="text-right font-medium">{row.text}</dd>
                  </React.Fragment>
                ))}
              </dl>
              {params.enableRelease && !r.ballistic && (
                <p className="mt-2 text-stone-700">No release numbers: see the release-beyond-swing warning above.</p>
              )}
            </details>
            <p className="text-sm text-stone-700">
              {clearZoneText(r, system)}
            </p>
          </div>

          <section aria-label="Settings" className="space-y-3">
            <div className="flex gap-2 flex-wrap items-center">
              <div role="group" aria-label="Units" className="inline-flex border border-stone-400 rounded">
                {['metric', 'imperial'].map((u) => (
                  <button key={u} type="button" aria-pressed={system === u} onClick={() => setState((s) => ({ ...s, system: u }))}
                    className={`px-3 py-1 text-sm first:rounded-l last:rounded-r focus-visible:relative focus-visible:z-10 ${system === u ? 'bg-stone-800 text-white' : 'bg-white'}`}>{u}</button>
                ))}
              </div>
              <button type="button" onClick={share} className="px-3 py-1 text-sm border border-stone-400 rounded bg-white">{copied ? 'Link copied' : 'Copy share link'}</button>
              <span className="sr-only" role="status" aria-atomic="true">{copied ? 'Link copied.' : ''}</span>
              <button type="button" ref={resetRef} onClick={reset} className="px-3 py-1 text-sm border border-stone-400 rounded bg-white">Reset</button>
              <button type="button" onClick={() => setBaseline(baseline ? null : params)} className="px-3 py-1 text-sm border border-stone-400 rounded bg-white">{baseline ? 'Clear baseline' : 'Pin as baseline'}</button>
              <button type="button" onClick={() => window.print()} className="px-3 py-1 text-sm border border-stone-400 rounded bg-white">Print</button>
              {/* Last in the row, so showing or hiding it never slides another button under the pointer. */}
              {canUndo && <button type="button" onClick={undoReset} className="px-3 py-1 text-sm border border-stone-400 rounded bg-white">Undo reset</button>}
              <span className="sr-only" role="status" aria-atomic="true">{canUndo ? 'Settings reset. Undo reset is available.' : ''}</span>
            </div>

            <fieldset className="border border-stone-300 rounded p-2">
              <legend className="text-sm font-medium px-1">Mode</legend>
              {MODES.map(([v, label]) => (
                <label key={label} className="flex items-center gap-2 py-1">
                  <input type="radio" name="mode" checked={params.enableRelease === v} onChange={() => set('enableRelease', v)} /> {label}
                </label>
              ))}
            </fieldset>

            {shownSpecs(params).map((spec) => (
              <Field key={spec.key} spec={spec} value={params[spec.key]} system={system} onChange={(v) => set(spec.key, v)} extraHint={spec.key === 'releaseAngle' ? releaseHint(r) : ''} />
            ))}
            <p className="text-xs text-stone-600">{heuristicsNote(system)}</p>
            <details className="border border-stone-300 rounded p-2 text-sm">
              <summary className="cursor-pointer font-medium rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800">Testing ideas</summary>
              <p className="mt-2 text-stone-700">Ideas for testing with sandbag dummies only. Never launch a person.</p>
              <ul className="list-disc pl-5 mt-1 space-y-1 text-stone-700">
                {TEST_IDEAS.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </details>
          </section>
        </div>
      </main>
      <SiteFooter />
      {showBar && (
        <div ref={barRef} aria-hidden="true" data-testid="summary-bar" className={`lg:hidden fixed inset-x-0 bottom-0 z-40 border-t-2 px-4 py-2 text-sm ${LEVEL_STYLE[r.overall]}`}>
          <span className="font-semibold">{summary}</span> <span className="font-bold whitespace-nowrap">{LEVEL_ICON[r.overall]} {overallText}</span>
        </div>
      )}
    </div>
  );
}
