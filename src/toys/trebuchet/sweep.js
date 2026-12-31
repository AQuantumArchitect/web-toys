// Kid Lobber sweep: one band readout across one setting's slider range.
// Pure and built only from computeLobber, so it adds no physics of its own.
import { computeLobber } from './physics.js';
import { LEVEL_TEXT, PARAM_SPECS, SAFETY_BANDS, fmt, fmtCeil, fmtFloor } from './ui.js';

const dangerCodes = (result) => result.warnings.filter((w) => w.level === 'danger').map((w) => w.code);
const dangerNames = {
  'rider-underground': 'Rider starts at or below ground',
  'swing-ground-collision': 'Swing hits the ground',
  'swing-past-horizontal': 'Swing past horizontal',
  'release-beyond-swing': 'Release angle beyond reach',
  'release-underground': 'Release below ground',
};

const specFor = (key) => {
  const spec = PARAM_SPECS.find((s) => s.key === key);
  if (!spec) throw new Error(`Unknown setting: ${key}`);
  return spec;
};

// Points { x, value, level, dangers } for `samples` evenly spaced values of `key` from its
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
    const result = computeLobber({ ...params, [key]: x });
    const band = result.bands[metric];
    return { x, value: band.value, level: band.level, dangers: dangerCodes(result) };
  });
}

export const EDGE_TOLERANCE = 1e-6;

// Return the non-warning side of the bracket, so shading always extends outward.
function outsideEdge(a, b, code, probe, tolerance = EDGE_TOLERANCE) {
  let [outside, inside] = a.dangers.includes(code) ? [b, a] : [a, b];
  while (Math.abs(inside.x - outside.x) > tolerance) {
    const x = (outside.x + inside.x) / 2;
    if (x === outside.x || x === inside.x) break;
    const mid = probe(x);
    if (mid.dangers.includes(code)) inside = mid;
    else outside = mid;
  }
  return outside;
}

export function dangerRanges(params, key, points) {
  const probe = (x) => ({ x, dangers: dangerCodes(computeLobber({ ...params, [key]: x })) });
  // Release height is checked only while reachable. Probe the last reachable
  // value too, or a short underground interval can hide between two samples.
  const samples = [];
  const beyond = 'release-beyond-swing';
  for (const point of points) {
    const prev = samples.at(-1);
    if (prev && prev.dangers.includes(beyond) !== point.dangers.includes(beyond)) {
      const reachable = outsideEdge(prev, point, beyond, probe, 0);
      if (reachable.x > prev.x && reachable.x < point.x) samples.push(reachable);
    }
    samples.push(point);
  }

  const ranges = [];
  for (const code of new Set(samples.flatMap((p) => p.dangers))) {
    let start = samples[0].dangers.includes(code) ? samples[0].x : null;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i];
      if (a.dangers.includes(code) === b.dangers.includes(code)) continue;
      const edge = outsideEdge(a, b, code, probe).x;
      if (start === null) start = edge;
      else {
        ranges.push({ code, start, end: edge });
        start = null;
      }
    }
    if (start !== null) ranges.push({ code, start, end: samples.at(-1).x });
  }
  return ranges;
}

export function dangerLabel({ code, start, end }, key, system) {
  const { kind } = specFor(key);
  return `${dangerNames[code] ?? code}: ${fmtFloor(start, kind, system, 2)}–${fmtCeil(end, kind, system, 2)}`;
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
