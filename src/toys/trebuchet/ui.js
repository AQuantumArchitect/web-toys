// Kid Lobber UI helpers: units, URL state, readout text. Pure and testable; physics stays metric.
import { ARM_MASS_PER_METRE, DEFAULT_PARAMS, EFFICIENCY, SAFETY_BANDS } from './constants.js';

export const NOTICE = {
  lead: 'This is a simplified physics toy with rough estimates.',
  rules: 'Never launch a person. Test only with sandbags (sandbag dummies). Real rides need real engineering review.',
  origin: 'It started as an 18-inch marble trebuchet that throws marbles for my kids; this is the "what if it were much bigger?" daydream.',
};

// Footnote from the original design chat (spec, Mechanism). Sandbag dummies only.
export const TEST_IDEAS = [
  'Run sandbag dummy runs first, and only ever with sandbags, long before anything else is trusted.',
  'Mount the rig on a dock so a short landing is still water and a sandbag does not hit hard ground.',
  'Try mildly elastic tethers on the sandbag to soften the end of its flight.',
  'Put a phone in a bag of rice inside the sandbag and use its accelerometer (an app like phyphox works) to measure the real peak g.',
  'Use a parent-operated trigger, so an adult stands clear and releases the arm by a long line.',
];

const FT = 3.28084;
const LB = 2.20462;

export const UNITS = {
  metric: { length: ['m', 1], mass: ['kg', 1], speed: ['m/s', 1], massPerLength: ['kg/m', 1] },
  imperial: { length: ['ft', FT], mass: ['lb', LB], speed: ['ft/s', FT], massPerLength: ['lb/ft', LB / FT] },
};

// kind: unit family (or 'deg' / 'ratio' / 'x', which never convert). Ranges are metric.
export const PARAM_SPECS = [
  { key: 'armLength', label: 'Arm length (total beam)', kind: 'length', min: 1, max: 12, step: 0.1 },
  { key: 'armRatio', label: 'Arm ratio (long : short)', kind: 'ratio', min: 1.5, max: 8, step: 0.1 },
  { key: 'counterWeight', label: 'Counterweight', kind: 'mass', min: 10, max: 2000, step: 10 },
  { key: 'projectileWeight', label: 'Rider (sandbag) weight', kind: 'mass', min: 5, max: 120, step: 1 },
  { key: 'slingLength', label: 'Sling length', kind: 'length', min: 0.5, max: 6, step: 0.1 },
  { key: 'startAngle', label: 'Start angle (from horizontal)', kind: 'deg', min: 0, max: 80, step: 1 },
  { key: 'fulcrumHeight', label: 'Fulcrum height', kind: 'length', min: 1, max: 15, step: 0.1 },
  { key: 'releaseAngle', label: 'Release angle (from vertical)', kind: 'deg', min: 0, max: 90, step: 1, ballisticOnly: true },
  { key: 'landingZoneMultiplier', label: 'Landing zone (× max height)', kind: 'x', min: 0.5, max: 2, step: 0.1 },
];

// Mode radio labels, keyed by `enableRelease`.
export const MODES = [[false, 'Pendulum swing (default, safest)'], [true, 'Ballistic release']];

// The fields shown for this mode (release angle only in ballistic mode).
export const shownSpecs = (params) => PARAM_SPECS.filter((s) => !s.ballisticOnly || params.enableRelease);

export function unitFor(kind, system) {
  if (kind === 'deg') return ['°', 1];
  if (kind === 'ratio') return ['', 1];
  if (kind === 'x') return ['×', 1];
  return UNITS[system][kind];
}
export const toDisplay = (v, kind, system) => v * unitFor(kind, system)[1];
export const toMetric = (v, kind, system) => v / unitFor(kind, system)[1];
export const round = (v, d = 1) => Number(v.toFixed(d));

// Decide what a typed draft means. `value` is metric and clamped to the spec
// range (null for empty/garbage); `inRange` says whether the text itself was
// already inside the range, i.e. safe to commit while the user is still typing.
export function parseDraft(text, spec, system) {
  const t = String(text ?? '').trim();
  const n = t === '' ? NaN : Number(t);
  if (!Number.isFinite(n)) return { value: null, inRange: false };
  const metric = toMetric(n, spec.kind, system);
  const value = Math.min(spec.max, Math.max(spec.min, metric));
  return { value, inRange: value === metric };
}

// The number a field shows for a metric value: display units, 2 decimals.
export const shownValue = (value, spec, system) => round(toDisplay(value, spec.kind, system), 2);

// True when the draft is just the shown number (untouched, or typed back in).
// Committing it would round-trip value -> rounded display -> metric and drift
// (5 m shows as 16.4 ft, which converts back to 4.99872 m).
export function isShownDraft(draft, value, spec, system) {
  const t = String(draft ?? '').trim();
  return t !== '' && Number(t) === shownValue(value, spec, system);
}

// Metric value to commit on blur/Enter (clamped to the spec range), or null to
// leave `value` alone: unparseable drafts and drafts equal to the shown number.
export function commitDraft(draft, value, spec, system) {
  if (isShownDraft(draft, value, spec, system)) return null;
  return parseDraft(draft, spec, system).value;
}

// Metric value to commit while typing, or null to wait. `base` is the value the
// field had when focused: typing its shown number back in (after keystrokes like
// '16' already committed) restores `base` exactly instead of a rounded copy.
export function typingValue(draft, value, base, spec, system) {
  if (isShownDraft(draft, base, spec, system)) return value === base ? null : base;
  const { value: v, inRange } = parseDraft(draft, spec, system);
  return inRange && !isShownDraft(draft, value, spec, system) ? v : null;
}

// Note under a field while its draft is a number outside the range: typingValue
// ignores it, so say which limit it crosses and what blur/Enter (commitDraft)
// will commit. '' for empty/garbage drafts, the shown number and in-range drafts.
export function draftNote(draft, value, spec, system) {
  if (isShownDraft(draft, value, spec, system)) return '';
  const { value: v, inRange } = parseDraft(draft, spec, system);
  if (v === null || inRange) return '';
  const [u] = unitFor(spec.kind, system);
  const uses = `${shownValue(v, spec, system)}${u ? ' ' + u : ''}`.replace(/ ([°×])$/, '$1');
  const side = v === spec.max ? 'Above the maximum' : 'Below the minimum';
  return `${side}: leaving the field uses ${uses}`;
}

// Imperial slider steps per field (display units); every other field keeps its metric step.
const IMPERIAL_STEP = { armLength: 0.5, counterWeight: 10, projectileWeight: 1, slingLength: 0.5, fulcrumHeight: 0.5 };

// Slider min/max/step in display units. Imperial ends round inward onto the step
// grid, so every slider position converts back to a metric value inside the spec range.
export function sliderSpec(spec, system) {
  const step = system === 'imperial' ? IMPERIAL_STEP[spec.key] : undefined;
  if (!step) return { min: spec.min, max: spec.max, step: spec.step };
  const snap = (v, f) => round(f(toDisplay(v, spec.kind, system) / step) * step, 6);
  return {
    min: snap(spec.min, (x) => Math.ceil(x - 1e-9)),
    max: snap(spec.max, (x) => Math.floor(x + 1e-9)),
    step,
  };
}

// Metric value one slider step up (direction 1) or down (-1) from `value`, for the
// arrow keys in a number field. The grid is the slider's display-unit step; an
// off-grid value moves to the next grid point that way. Lands on the same value
// the slider would give, clamped to the spec range, so a limit returns `value`.
export function stepValue(value, spec, system, direction) {
  const { step } = sliderSpec(spec, system);
  const k = toDisplay(value, spec.kind, system) / step;
  const i = direction > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1;
  const metric = toMetric(round(i * step, 6), spec.kind, system);
  return Math.min(spec.max, Math.max(spec.min, metric));
}

// Allowed range in the current units, rounded inward so both ends are typeable.
export function rangeText(spec, system) {
  const [u] = unitFor(spec.kind, system);
  const lo = Math.ceil(toDisplay(spec.min, spec.kind, system) * 10 - 1e-9) / 10;
  const hi = Math.floor(toDisplay(spec.max, spec.kind, system) * 10 + 1e-9) / 10;
  return `${lo}\u2013${hi}${u ? ' ' + u : ''}`;
}
// Show one decimal, but never let a nonzero margin read as "0".
const show = (v, d = 1) => (round(v, d) === 0 && v !== 0 ? v.toFixed(d + 2) : v.toFixed(d));
export function fmt(v, kind, system, d = 1) {
  if (!Number.isFinite(v)) return 'N/A';
  const [u, f] = unitFor(kind, system);
  const value = v * f;
  if (!Number.isFinite(value)) return 'N/A';
  return `${show(value, d)}${u ? ' ' + u : ''}`.replace(/ ([°×])$/, '$1');
}

// Print sheet setup table: the mode, then every field shown for it, with the
// field's label and the number it shows (same decimals) in the selected units.
export function setupRows(params, system) {
  const mode = MODES.find(([v]) => v === Boolean(params.enableRelease))[1];
  return [
    { key: 'mode', label: 'Mode', text: mode },
    ...shownSpecs(params).map((spec) => {
      const d = (String(shownValue(params[spec.key], spec, system)).split('.')[1] || '').length;
      return { key: spec.key, label: spec.label, text: fmt(params[spec.key], spec.kind, system, d) };
    }),
  ];
}

// Rounded in one direction only, with the same 1e-9 float tolerance, so an exact value is kept.
function fmtDir(v, kind, system, d, dir) {
  if (!Number.isFinite(v)) return 'N/A';
  const [u, f] = unitFor(kind, system);
  const value = v * f;
  if (!Number.isFinite(value)) return 'N/A';
  const k = 10 ** d;
  const out = (dir < 0 ? Math.floor(value * k + 1e-9) : Math.ceil(value * k - 1e-9)) / k;
  return `${out.toFixed(d)}${u ? ' ' + u : ''}`.replace(/ ([°×])$/, '$1');
}

// A limit shown rounded down, so it is never printed above its true value.
export const fmtFloor = (v, kind, system, d = 1) => fmtDir(v, kind, system, d, -1);

// An extent shown rounded up, so it is never printed below its true value.
export const fmtCeil = (v, kind, system, d = 1) => fmtDir(v, kind, system, d, 1);

// A value that strictly exceeds a limit, shown beside the limit (rounded down)
// with extra decimals until the two strings differ.
function fmtOver(v, limit, kind, system) {
  const [u, f] = unitFor(kind, system);
  const value = v * f;
  const lim = Number(fmtFloor(limit, kind, system).replace(/[^\d.\-]/g, ''));
  if (!Number.isFinite(value) || !Number.isFinite(lim)) return fmt(v, kind, system);
  let text = show(value);
  for (let d = 2; d <= 3 && Number(text) <= lim; d++) text = value.toFixed(d);
  if (Number(text) <= lim) text = ((Math.floor(lim * 1000) + 1) / 1000).toFixed(3);
  return `${text}${u ? ' ' + u : ''}`.replace(/ ([°×])$/, '$1');
}

export function heuristicsNote(system) {
  const efficiency = Math.round(EFFICIENCY * 100);
  const armMass = fmt(ARM_MASS_PER_METRE, 'massPerLength', system).replace(/\.0 /, ' ');
  return `Efficiency (${efficiency}%) and arm mass (${armMass}) are rough heuristics, not measurements.`;
}

// Which release angles this setup can reach, shown beside the release-angle field. '' if not computable.
export function releaseHint(r) {
  const a = r && r.geometry && r.geometry.maxSwingAngle;
  if (typeof a !== 'number' || !Number.isFinite(a)) return '';
  if (a >= 90 - 1e-9) return 'Every angle is reachable with this setup';
  return `Reachable up to ${fmtFloor(a, 'deg', 'metric')} with this setup`;
}

export function warningText({ code, values }, system) {
  switch (code) {
    case 'rider-underground':
      return `Rider starts below ground (${fmt(values.height, 'length', system)}). Raise the fulcrum or shorten the arm/sling.`;
    case 'swing-ground-collision':
      return `Swing path hits the ground (bottom at ${fmt(values.height, 'length', system)}). Fulcrum is too low for this arm and sling.`;
    case 'swing-past-horizontal':
      return `The calculated rise of ${fmtOver(values.heightGain, values.radius, 'length', system)} exceeds the swing radius of ${fmtFloor(values.radius, 'length', system)}, so the sling could go slack past horizontal. Use less counterweight, a heavier sandbag, or a longer sling.`;
    case 'counterweight-ground-collision':
      return `Counterweight arm may strike the ground (reaches up to ${fmt(-values.clearance, 'length', system)} below ground level). Raise the fulcrum or shorten the short arm by increasing the arm ratio.`;
    case 'release-beyond-swing':
      return `Release angle ${fmtOver(values.releaseAngle, values.maxSwingAngle, 'deg', system)} is beyond the maximum swing of ${fmtFloor(values.maxSwingAngle, 'deg', system)}. Not enough energy; showing the pendulum result instead.`;
    case 'release-underground':
      return `Release happens below ground (${fmt(values.height, 'length', system)}). This trajectory is not possible.`;
    case 'no-counterweight-drop':
      return `At a start angle of ${fmt(values.startAngle, 'deg', system)} the counterweight does not fall, so nothing launches. Raise the start angle.`;
  }
}

const METRIC_KIND = { peakG: 'g', maxHeight: 'length', impactSpeed: 'speed' };
// A band readout in the selected units (g never converts).
export function fmtMetric(metric, v, system) {
  const kind = METRIC_KIND[metric];
  return kind === 'g' ? `${show(v, 1)} g` : fmt(v, kind, system);
}

// Display unit and factor for a band metric (g never converts).
function metricUnit(metric, system) {
  const kind = METRIC_KIND[metric];
  return kind === 'g' ? ['g', 1] : unitFor(kind, system);
}

export const LEVEL_TEXT = { safe: 'SAFE', caution: 'CAUTION', danger: 'DANGER', unknown: 'N/A' };

export function bandValueText(metric, band, system) {
  if (!Number.isFinite(band.value)) return 'N/A';
  const [unit, factor] = metricUnit(metric, system);
  const value = band.value * factor;
  const nextEdge = band.level === 'safe' ? band.caution : band.level === 'caution' ? band.danger : Infinity;
  const edge = nextEdge * factor;
  // The margin also shows the edge rounded to one decimal.
  const limit = Math.min(edge, round(edge));

  let text = show(value);
  for (let decimals = 2; decimals <= 3 && Number(text) >= limit; decimals++) {
    text = value.toFixed(decimals);
  }
  if (Number(text) >= limit) {
    // Use the highest three-decimal value strictly below the edge.
    text = ((Math.ceil(limit * 1000) - 1) / 1000).toFixed(3);
  }
  return `${text} ${unit}`;
}

const isZeroMargin = (text) => /^-?0\.0+ /.test(text);

// How far the value sits from the band edges, in words (Luke's bug #1: number + band + distance).
export function marginText(metric, band, system) {
  if (band.value === null) return 'Not computable for this geometry.';
  const f = (v) => fmtMetric(metric, v, system);
  const { value, caution, danger } = band;
  if (band.level === 'safe') {
    // Float noise can leave a hair of margin that would print as "0.000"; say it in words instead.
    if (caution - value < 0.0005) return `right at the caution edge (${f(caution)})`;
    return `${f(caution - value)} under the caution edge (${f(caution)})`;
  }
  if (band.level === 'caution') {
    const overCaution = f(value - caution);
    const underDanger = f(danger - value);
    const cautionText = isZeroMargin(overCaution)
      ? `right at the caution edge (${f(caution)})`
      : `${overCaution} over the caution edge (${f(caution)})`;
    const dangerText = isZeroMargin(underDanger)
      ? `right at the danger edge (${f(danger)})`
      : `${underDanger} under danger (${f(danger)})`;
    return `${cautionText}, ${dangerText}`;
  }
  const overDanger = f(value - danger);
  return isZeroMargin(overDanger)
    ? `right at the danger edge (${f(danger)})`
    : `${overDanger} over the danger edge (${f(danger)})`;
}

// The pinned baseline value and the signed change to the current one, in the readout's units.
// The change is taken between the two printed readouts (at the finer of their precisions), so
// pinned + change always equals what the readout shows; equal readouts say 'same as pinned'.
export function baselineText(metric, band, baseBand, system) {
  if (!Number.isFinite(baseBand.value)) return 'pinned N/A';
  const pinnedText = bandValueText(metric, baseBand, system);
  if (!Number.isFinite(band.value)) return `pinned ${pinnedText}, now N/A`;
  const [unit] = metricUnit(metric, system);
  const number = (text) => text.split(' ')[0];
  const decimals = (text) => (number(text).split('.')[1] || '').length;
  const nowText = bandValueText(metric, band, system);
  const d = Math.max(decimals(pinnedText), decimals(nowText));
  const delta = round(Number(number(nowText)) - Number(number(pinnedText)), d);
  if (delta === 0) return 'same as pinned';
  return `pinned ${pinnedText}, ${delta > 0 ? '+' : '-'}${Math.abs(delta).toFixed(d)} ${unit}`;
}

// False when the summary reads N/A, so the clear zone and diagram must not claim a landing either.
export function landingKnown(r) {
  return r.landingDistance !== null && r.impactSpeed !== null && r.peakGFelt !== null;
}

export function clearZoneText(r, system) {
  if (!landingKnown(r)) return 'Clear zone: N/A for this geometry.';
  return `Clear zone: ${fmtFloor(r.landingZone.min, 'length', system)} to ${fmtCeil(r.landingZone.max, 'length', system)} from the base.`;
}

// Diagram label: the zone's near edge rounds down and its far edge up, so it never shrinks the zone.
export function landingZoneLabel(r, system) {
  return `landing zone ${fmtFloor(r.landingZone.min, 'length', system, 0)}\u2013${fmtCeil(r.landingZone.max, 'length', system, 0)}`;
}

// Predicted landing as the summary prints it ("12.3 m ± 4.0 m"), or N/A when the summary reads N/A.
export function landingText(r, system) {
  if (!landingKnown(r)) return 'N/A';
  return `${fmt(r.landingDistance, 'length', system)} ± ${fmtCeil(r.landingZone.halfWidth, 'length', system)}`;
}

export function summaryLine(r, system) {
  if (!landingKnown(r)) return 'Lands at N/A: this geometry does not work. See the warnings below.';
  const speed = bandValueText('impactSpeed', r.bands.impactSpeed, system);
  const peakG = bandValueText('peakG', r.bands.peakG, system);
  return `Lands at ${landingText(r, system)} at ${speed}, peak ${peakG}`;
}

// Print sheet sandbag test log: length headers name the selected unit, and the
// predicted row reuses the summary's landing and the readouts' own strings.
export const TEST_LOG_RUNS = 3;
export function testLog(r, system) {
  const [length] = unitFor('length', system);
  return {
    headers: ['Run', `Landing distance (${length})`, `Max height (${length})`, 'Peak g (phone)', 'Notes'],
    predicted: [
      'Predicted',
      landingText(r, system),
      bandValueText('maxHeight', r.bands.maxHeight, system),
      bandValueText('peakG', r.bands.peakG, system),
      '',
    ],
  };
}

// Where the counterweight's drop energy goes: rider vs. losses (heuristic efficiency). Null if not computable.
export function energyBudget(r) {
  const e = r && r.energy;
  if (!e || !Number.isFinite(e.potential) || !Number.isFinite(e.usable) || !(e.potential > 0)) return null;
  const rider = Math.min(Math.max(e.usable, 0), e.potential);
  const total = e.potential;
  const riderFraction = rider / total;
  return {
    total,
    segments: [
      { key: 'rider', joules: rider, fraction: riderFraction },
      { key: 'losses', joules: total - rider, fraction: 1 - riderFraction },
    ],
  };
}
// `potential` (J) lets a zero drop say so instead of reading N/A.
export function energyText(budget, efficiency, potential) {
  if (!budget && potential === 0) return 'Counterweight drop 0.0 kJ: the counterweight does not drop at this start angle, so no energy reaches the rider.';
  if (!budget) return 'Energy budget: N/A for this geometry.';
  const kj = (j) => `${(j / 1000).toFixed(1)} kJ`;
  const [rider, losses] = budget.segments;
  return `Counterweight drop ${kj(budget.total)}: ${kj(rider.joules)} to the rider, ${kj(losses.joules)} lost (heuristic ${Math.round(efficiency * 100)}% efficiency)`;
}

// Model details: the geometry and (in ballistic mode) release numbers behind the readouts. Never throws, null shows N/A.
export function detailRows(r, system) {
  const g = (r && r.geometry) || {};
  const num = (v) => (typeof v === 'number' ? v : NaN);
  const startRad = ((r && r.params && num(r.params.startAngle)) * Math.PI) / 180;
  const drop = num(g.shortArm) * Math.sin(startRad);
  const feltBand = r && r.bands && r.bands.peakG;
  const rows = [
    ['Long arm', fmt(num(g.longArm), 'length', system)],
    ['Short arm', fmt(num(g.shortArm), 'length', system)],
    ['Swing radius (fulcrum to rider)', fmt(num(g.radius), 'length', system)],
    ['Counterweight drop', fmt(drop, 'length', system)],
    ['Rider start height', fmt(num(g.riderStartHeight), 'length', system)],
    ['Swing bottom height', fmt(num(g.swingBottomHeight), 'length', system)],
    ['Swing rise', fmt(num(g.swingRise), 'length', system)],
    ['Max swing angle', fmtFloor(num(g.maxSwingAngle), 'deg', system)],
    ['Peak swing speed (bottom)', fmt(num(r && r.energy && r.energy.maxSpeed), 'speed', system)],
    ['Centripetal g at bottom', Number.isFinite(num(r && r.peakG)) ? fmtMetric('peakG', r.peakG, system) : 'N/A'],
    ['Felt g at bottom (centripetal + 1 g)', feltBand ? bandValueText('peakG', feltBand, system) : 'N/A'],
    ['Arm mass (heuristic)', fmt(num(g.armMass), 'mass', system)],
  ];
  const b = r && r.ballistic;
  if (b && r.params && r.params.enableRelease) {
    const t = num(b.flightTime);
    rows.push(
      ['Release point (from base)', fmt(num(b.releaseX), 'length', system)],
      ['Release height', fmt(num(b.releaseHeight), 'length', system)],
      ['Release speed', fmt(num(b.releaseSpeed), 'speed', system)],
      ['Horizontal release speed', fmt(num(b.vx), 'speed', system)],
      ['Vertical release speed', fmt(num(b.vy), 'speed', system)],
      ['Flight time', Number.isFinite(t) ? `${show(t, 1)} s` : 'N/A'],
      ['Apex height', fmt(num(b.apexHeight), 'length', system)],
      ['Flight distance (from release)', fmt(num(b.range), 'length', system)],
    );
  }
  return rows.map(([label, text]) => ({ label, text }));
}

// --- URL state: metric values, short keys; `u=imp` for imperial. Unknown/garbage keys fall back to defaults.
export function toQuery(params, system) {
  const q = new URLSearchParams();
  for (const k of Object.keys(DEFAULT_PARAMS)) {
    if (params[k] === DEFAULT_PARAMS[k]) continue;
    q.set(k, k === 'enableRelease' ? (params[k] ? '1' : '0') : String(params[k]));
  }
  if (system === 'imperial') q.set('u', 'imp');
  return q.toString();
}
// True when every param is exactly its default, i.e. Reset would change nothing in the URL.
export const atDefaults = (params) => toQuery(params, 'metric') === '';
export function fromQuery(search) {
  const q = new URLSearchParams(search);
  const params = { ...DEFAULT_PARAMS };
  for (const spec of PARAM_SPECS) {
    const raw = q.get(spec.key);
    const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
    if (Number.isFinite(n)) params[spec.key] = Math.min(spec.max, Math.max(spec.min, n));
  }
  if (q.get('enableRelease') === '1') params.enableRelease = true;
  return { params, system: q.get('u') === 'imp' ? 'imperial' : 'metric' };
}

export { SAFETY_BANDS };
