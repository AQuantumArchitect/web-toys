// Kid Lobber sweep: one band readout across one setting's slider range.
// Pure and built only from computeLobber, so it adds no physics of its own.
import { computeLobber } from './physics.js';
import { LEVEL_TEXT, PARAM_SPECS, SAFETY_BANDS, fmt } from './ui.js';

const specFor = (key) => {
  const spec = PARAM_SPECS.find((s) => s.key === key);
  if (!spec) throw new Error(`Unknown setting: ${key}`);
  return spec;
};

// Points { x, value, level } for `samples` evenly spaced values of `key` from its
// slider min to max, plus the setup's own value, sorted by x. `value` is the
// band value from computeLobber (null where the band is unknown).
export function sweep(params, key, metric, samples = 41) {
  const spec = specFor(key);
  if (!SAFETY_BANDS[metric]) throw new Error(`Unknown readout: ${metric}`);
  const n = Number.isFinite(samples) ? Math.max(2, Math.floor(samples)) : 41;
  const xs = Array.from({ length: n }, (_, i) => (i === n - 1 ? spec.max : spec.min + ((spec.max - spec.min) * i) / (n - 1)));
  const current = computeLobber(params).params[key];
  if (current >= spec.min && current <= spec.max && !xs.includes(current)) xs.push(current);
  xs.sort((a, b) => a - b);
  return xs.map((x) => {
    const band = computeLobber({ ...params, [key]: x }).bands[metric];
    return { x, value: band.value, level: band.level };
  });
}

// Known levels in band order; the edge below LEVELS[k] is SAFETY_BANDS[metric][LEVELS[k]].
const LEVELS = ['safe', 'caution', 'danger'];
const RANK = { safe: 0, caution: 1, danger: 2 };

// Where the readout changes band along a sweep, in x order: { x, from, to }.
// Edge crossings between two known points are interpolated to the edge value;
// a change to or from unknown is placed at the first point in the new state.
export function crossings(points, metric) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.level === b.level) continue;
    if (a.value === null || b.value === null) {
      out.push({ x: b.x, from: a.level, to: b.level });
      continue;
    }
    // Edges passed, in the order the line meets them as x increases.
    const ra = RANK[a.level];
    const rb = RANK[b.level];
    const ks = [];
    if (rb > ra) for (let k = ra + 1; k <= rb; k++) ks.push(k);
    else for (let k = ra; k > rb; k--) ks.push(k);
    for (const k of ks) {
      const edge = SAFETY_BANDS[metric][LEVELS[k]];
      const t = Math.min(1, Math.max(0, (edge - a.value) / (b.value - a.value)));
      const [from, to] = rb > ra ? [LEVELS[k - 1], LEVELS[k]] : [LEVELS[k], LEVELS[k - 1]];
      out.push({ x: a.x + t * (b.x - a.x), from, to });
    }
  }
  return out;
}

// Decimals for a setting value in sweep text: whole numbers for whole-step sliders.
export const sweepDecimals = (spec) => (spec.step >= 1 ? 0 : 1);

// A setting value in the selected units, as the sweep chart and its label show it.
export function sweepX(key, x, system) {
  const spec = specFor(key);
  return fmt(x, spec.kind, system, sweepDecimals(spec));
}

// Accessible description of a sweep: the range, the readout, each band crossing
// (with the setting value where it happens) or that it stays in one band.
export function sweepLabel(points, key, metric, current, system) {
  const spec = specFor(key);
  const x = (v) => sweepX(key, v, system);
  const head = `${SAFETY_BANDS[metric].label} as ${spec.label} goes from ${x(spec.min)} to ${x(spec.max)}`;
  const tail = `Current setting ${x(current)}`;
  const cross = crossings(points, metric);
  if (!points.length) return `${head}: N/A. ${tail}.`;
  if (!cross.length) {
    const level = points[0].level;
    const stays = level === 'unknown' ? 'N/A across the whole range' : `stays in one band, ${LEVEL_TEXT[level]}, across the whole range`;
    return `${head}: ${stays}. ${tail}.`;
  }
  const parts = [`${LEVEL_TEXT[points[0].level]} at ${x(points[0].x)}`];
  for (const c of cross) {
    if (c.to === 'unknown') parts.push(`N/A from near ${x(c.x)}`);
    else if (c.from === 'unknown') parts.push(`${LEVEL_TEXT[c.to]} from near ${x(c.x)}`);
    else if (RANK[c.to] > RANK[c.from]) parts.push(`reaches ${LEVEL_TEXT[c.to]} near ${x(c.x)}`);
    else parts.push(`drops to ${LEVEL_TEXT[c.to]} near ${x(c.x)}`);
  }
  return `${head}: ${parts.join(', ')}. ${tail}.`;
}
