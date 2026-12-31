import React, { useMemo, useState } from 'react';
import { SAFETY_BANDS } from './constants.js';
import { fmtMetric, shownSpecs } from './ui.js';
import { dangerRanges, sweep, sweepLabel, sweepX } from './sweep.js';

// Chart frame in viewBox units; the SVG scales to its container width.
const W = 320;
const H = 186;
const KEY_H = 16; // extra height for the danger key row, only when a danger range is drawn
const PLOT = { left: 58, right: 310, top: 8, bottom: 148 };
const BAND_FILL = { caution: '#fef3c7', danger: '#fee2e2' }; // amber-100, red-100
const BAND_TEXT = { caution: '#78350f', danger: '#7f1d1d' }; // amber-900, red-900
const WARN = '#b91c1c'; // red-700: hatching where a danger design warning fires
const HATCH = 'sweep-danger-hatch';
const n = (v) => Number(v.toFixed(1));

// One readout across one setting's slider range, with the caution and danger bands shaded
// and the stretches where a danger design warning fires hatched in red, whatever the band says.
// The selections are component state only: never in the URL, share link or print sheet.
export default function SweepChart({ params, system }) {
  const specs = shownSpecs(params);
  const [vary, setVary] = useState('counterWeight');
  const [metric, setMetric] = useState('peakG');
  // While the chosen field is hidden (release angle in pendulum mode) the chart shows Counterweight;
  // the choice comes back with the field.
  const spec = specs.find((s) => s.key === vary) || specs.find((s) => s.key === 'counterWeight');
  const key = spec.key;
  const points = useMemo(() => sweep(params, key, metric), [params, key, metric]);
  const current = params[key];
  const label = sweepLabel(points, key, metric, current, system);

  const band = SAFETY_BANDS[metric];
  const known = points.filter((p) => p.value !== null).map((p) => p.value);
  const yMax = Math.max(band.danger, ...known) * 1.1;
  const sx = (x) => n(PLOT.left + ((x - spec.min) / (spec.max - spec.min)) * (PLOT.right - PLOT.left));
  const sy = (v) => n(PLOT.bottom - (v / yMax) * (PLOT.bottom - PLOT.top));

  // Line segments between known points; a null value leaves a gap.
  const runs = [];
  let run = [];
  for (const p of points) {
    if (p.value === null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(p);
  }
  if (run.length) runs.push(run);
  const here = points.find((p) => p.x === current);
  const yCaution = sy(band.caution);
  const yDanger = sy(band.danger);
  // Hatched columns over each danger range; a one-point range still gets a visible sliver.
  const warned = dangerRanges(points).map((r) => {
    const w = Math.max(2, sx(r.to) - sx(r.from));
    return { key: r.from, x: n(Math.min(sx(r.from), PLOT.right - w)), w: n(w) };
  });
  const h = warned.length ? H + KEY_H : H;

  return (
    <section aria-label="Sweep chart" data-testid="sweep-chart" className="lobber-sweep space-y-2">
      <h2 className="text-sm font-medium">How one setting changes one readout</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="sweep-vary" className="block text-sm">Vary</label>
          <select id="sweep-vary" value={key} onChange={(e) => setVary(e.target.value)} className="w-full max-w-full border border-stone-400 rounded px-2 py-1 bg-white text-sm">
            {specs.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="sweep-metric" className="block text-sm">Readout</label>
          <select id="sweep-metric" value={metric} onChange={(e) => setMetric(e.target.value)} className="w-full max-w-full border border-stone-400 rounded px-2 py-1 bg-white text-sm">
            {Object.entries(SAFETY_BANDS).map(([m, b]) => <option key={m} value={m}>{b.label}</option>)}
          </select>
        </div>
      </div>
      <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${h}`} className="block w-full h-auto" fontSize="10">
        <rect x={PLOT.left} y={yDanger} width={PLOT.right - PLOT.left} height={n(yCaution - yDanger)} fill={BAND_FILL.caution} />
        <rect x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={n(yDanger - PLOT.top)} fill={BAND_FILL.danger} />
        {warned.length > 0 && (
          <g data-testid="sweep-danger">
            <defs>
              <pattern id={HATCH} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="1.5" y1="0" x2="1.5" y2="6" stroke={WARN} strokeWidth="2" strokeOpacity="0.45" />
              </pattern>
            </defs>
            {warned.map((r) => (
              <g key={r.key}>
                <rect x={r.x} y={PLOT.top} width={r.w} height={PLOT.bottom - PLOT.top} fill={`url(#${HATCH})`} />
                <rect x={r.x} y={PLOT.bottom - 4} width={r.w} height="4" fill={WARN} />
              </g>
            ))}
            <rect x={PLOT.left} y={H + 2} width="14" height="10" fill={`url(#${HATCH})`} stroke={WARN} />
            <text x={PLOT.left + 20} y={H + 11} fill={BAND_TEXT.danger}>Hatched: a danger design warning fires</text>
          </g>
        )}
        {yDanger - PLOT.top >= 11 && <text x={PLOT.right - 4} y={PLOT.top + 10} textAnchor="end" fill={BAND_TEXT.danger}>DANGER</text>}
        {yCaution - yDanger >= 11 && <text x={PLOT.right - 4} y={yDanger + 10} textAnchor="end" fill={BAND_TEXT.caution}>CAUTION</text>}
        <path d={`M${PLOT.left} ${PLOT.top}V${PLOT.bottom}H${PLOT.right}`} fill="none" stroke="#a8a29e" />
        <text x={PLOT.left - 4} y={PLOT.top + 8} textAnchor="end" fill="#44403c">{fmtMetric(metric, yMax, system)}</text>
        <text x={PLOT.left - 4} y={PLOT.bottom} textAnchor="end" fill="#44403c">{fmtMetric(metric, 0, system)}</text>
        <text x={PLOT.left} y={PLOT.bottom + 14} fill="#44403c">{sweepX(key, spec.min, system)}</text>
        <text x={PLOT.right} y={PLOT.bottom + 14} textAnchor="end" fill="#44403c">{sweepX(key, spec.max, system)}</text>
        <text x={(PLOT.left + PLOT.right) / 2} y={PLOT.bottom + 32} textAnchor="middle" fill="#44403c">{spec.label}</text>
        {runs.map((r) => (r.length > 1
          ? <path key={r[0].x} d={r.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x)} ${sy(p.value)}`).join('')} fill="none" stroke="#292524" strokeWidth="2" strokeLinejoin="round" />
          : <circle key={r[0].x} cx={sx(r[0].x)} cy={sy(r[0].value)} r="1.5" fill="#292524" />))}
        <line x1={sx(current)} x2={sx(current)} y1={PLOT.top} y2={PLOT.bottom} stroke="#57534e" strokeDasharray="3 3" />
        {here && here.value !== null && <circle cx={sx(current)} cy={sy(here.value)} r="4.5" fill="#1c1917" stroke="#fff" strokeWidth="2" />}
      </svg>
    </section>
  );
}
