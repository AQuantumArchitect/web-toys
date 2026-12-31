// Kid Lobber sweep: one band readout across one setting's slider range.
// Pure and built only from computeLobber, so it adds no physics of its own.
import { computeLobber } from './physics.js';
import { LEVEL_TEXT, PARAM_SPECS, SAFETY_BANDS, fmt } from './ui.js';

const specFor = (key) => {
  const spec = PARAM_SPECS.find((s) => s.key === key);
  if (!spec) throw new Error(`Unknown setting: ${key}`);
  return spec;
};

// Points { x, value, level, danger } for `samples` evenly spaced values of `key` from its
// slider min to max, plus the setup's own value, sorted by x. `value` is the
// band value from computeLobber (null where the band is unknown); `danger` lists the
// codes of the danger-level design warnings computeLobber raises at x (empty when none).
export function sweep(params, key, metric, samples = 41) {
  const spec = specFor(key);
  if (!SAFETY_BANDS[metric]) throw new Error(`Unknown readout: ${metric}`);
  const n = Number.isFinite(samples) ? Math.max(2, Math.floor(samples)) : 41;
  const xs = Array.from({ length: n }, (_, i) => (i === n - 1 ? spec.max : spec.min + ((spec.max - spec.min) * i) / (n - 1)));
  const current = computeLobber(params).params[key];
  if (current >= spec.min && current <= spec.max && !xs.includes(current)) xs.push(current);
  xs.sort((a, b) => a - b);
  return xs.map((x) => {
    const r = computeLobber({ ...params, [key]: x });
    const band = r.bands[metric];
    const danger = r.warnings.filter((w) => w.level === 'danger').map((w) => w.code);
    return { x, value: band.value, level: band.level, danger };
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

// Where a danger design warning fires along a sweep, in x order: { from, to, fromMin, toMax, codes }.
// A warning has no value to interpolate, so, as `crossings` does for changes to or from unknown,
// each edge is placed at the first point in the new state: `from` is the first point with a
// danger warning, `to` the first point after it with none. `fromMin` / `toMax` mark a range that
// starts at the first point / is still firing at the last point (then `to` is the last x).
// `codes` lists every danger code seen in the range, in first-seen order.
export function dangerRanges(points) {
  const out = [];
  let open = null;
  points.forEach((p, i) => {
    const firing = p.danger.length > 0;
    if (firing && !open) open = { from: p.x, to: p.x, fromMin: i === 0, toMax: false, codes: [] };
    if (firing) for (const c of p.danger) if (!open.codes.includes(c)) open.codes.push(c);
    if (!firing && open) {
      open.to = p.x;
      out.push(open);
      open = null;
    }
  });
  if (open) out.push({ ...open, to: points.at(-1).x, toMax: true });
  return out;
}

// Decimals for a setting value in sweep text: whole numbers for whole-step sliders.
export const sweepDecimals = (spec) => (spec.step >= 1 ? 0 : 1);

// A setting value in the selected units, as the sweep chart and its label show it.
export function sweepX(key, x, system) {
  const spec = specFor(key);
  return fmt(x, spec.kind, system, sweepDecimals(spec));
}

// Where each danger range lies, in the selected units, e.g. "below near 6.6 m".
function dangerWhere(range, x) {
  if (range.fromMin && range.toMax) return 'across the whole range';
  if (range.fromMin) return `below near ${x(range.to)}`;
  if (range.toMax) return `above near ${x(range.from)}`;
  return `from near ${x(range.from)} to near ${x(range.to)}`;
}

// Accessible description of a sweep: the range, the readout, each band crossing
// (with the setting value where it happens) or that it stays in one band, then
// where a danger design warning fires, so a band alone never reads as the whole story.
export function sweepLabel(points, key, metric, current, system) {
  const spec = specFor(key);
  const x = (v) => sweepX(key, v, system);
  const head = `${SAFETY_BANDS[metric].label} as ${spec.label} goes from ${x(spec.min)} to ${x(spec.max)}`;
  const tail = `Current setting ${x(current)}`;
  const cross = crossings(points, metric);
  if (!points.length) return `${head}: N/A. ${tail}.`;
  const ranges = dangerRanges(points);
  const warned = ranges.length ? `; a danger design warning fires ${ranges.map((r) => dangerWhere(r, x)).join(' and ')}` : '';
  if (!cross.length) {
    const level = points[0].level;
    const stays = level === 'unknown' ? 'N/A across the whole range' : `stays in one band, ${LEVEL_TEXT[level]}, across the whole range`;
    return `${head}: ${stays}${warned}. ${tail}.`;
  }
  const parts = [`${LEVEL_TEXT[points[0].level]} at ${x(points[0].x)}`];
  for (const c of cross) {
    if (c.to === 'unknown') parts.push(`N/A from near ${x(c.x)}`);
    else if (c.from === 'unknown') parts.push(`${LEVEL_TEXT[c.to]} from near ${x(c.x)}`);
    else if (RANK[c.to] > RANK[c.from]) parts.push(`reaches ${LEVEL_TEXT[c.to]} near ${x(c.x)}`);
    else parts.push(`drops to ${LEVEL_TEXT[c.to]} near ${x(c.x)}`);
  }
  return `${head}: ${parts.join(', ')}${warned}. ${tail}.`;
}
