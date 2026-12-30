import { G, SAFETY_BANDS } from './constants.js';
import { fmt, landingKnown, landingZoneLabel, unitFor } from './ui.js';

const RAD = Math.PI / 180;
const STEPS = 24;
const TICK_EM = 0.6; // distance tick length below the water line, in ems
const CHAR_EM = 0.6; // estimated label width per character, in ems (as in landingLabelPlacement)
const LABEL_GAP_EM = 0.4; // clear space kept between neighbouring labels, in ems
const GUIDE_INSET_EM = 0.3; // height-guide labels end this far inside the right edge, in ems
const GUIDE_GAP_EM = 0.15; // clear space between a height guide and its label, in ems
export const GUIDE_DASH = [4, 3]; // height-guide dash pattern, in the diagram's stroke units

// Split a polyline into runs above and below the water line (y = 0), interpolating the crossings.
export function splitAtWater(points) {
  const runs = [];
  let cur = null;
  const push = (pt, below) => {
    if (!cur || cur.below !== below) {
      cur = { below, points: [] };
      runs.push(cur);
    }
    cur.points.push(pt);
  };
  points.forEach((pt, i) => {
    const below = pt[1] < 0;
    if (i > 0) {
      const prev = points[i - 1];
      if ((prev[1] < 0) !== below) {
        const f = prev[1] / (prev[1] - pt[1]);
        const cross = [prev[0] + (pt[0] - prev[0]) * f, 0];
        push(cross, !below);
        push(cross, below);
      }
    }
    push(pt, below);
  });
  return runs;
}

// Key entries for the lines a layout actually draws. Widths and dashes are in the diagram's stroke units
// (Diagram.jsx multiplies them by its own scale), so the swatches match the drawn lines.
export function diagramKey(layout) {
  if (!layout) return [];
  const amber = '#a16207';
  const entries = [{ id: 'arc', label: 'Rider swing arc', color: amber, width: 2, dash: [5, 4] }];
  if (layout.ballistic) entries.push({ id: 'flight', label: 'Flight after release', color: amber, width: 2, dash: null });
  if (layout.drop.length) entries.push({ id: 'drop', label: 'Drop to the water', color: amber, width: 2, dash: [2, 2] });
  entries.push({ id: 'counterweight', label: 'Counterweight swing', color: '#78716c', width: 1, dash: [3, 3] });
  const below = [layout.arc, layout.flight, layout.drop, layout.counterweightArc].some((pts) => splitAtWater(pts).some((run) => run.below));
  if (below) entries.push({ id: 'below', label: 'Below the water line', color: '#dc2626', width: 3, dash: null });
  const guides = layout.heightGuides || [];
  if (guides.length) entries.push({ id: 'guide', label: 'Max-height band edge', color: guides[0].color, width: 1, dash: GUIDE_DASH });
  return entries;
}

// Pure layout for the side view, in metres (y up). Returns null when the geometry does not compute.
export function diagramLayout(r, system = 'metric') {
  const p = r.params;
  const { longArm, shortArm, radius, maxSwingAngle } = r.geometry;
  if (![longArm, shortArm, radius, r.landingZone.max, maxSwingAngle].every(Number.isFinite)) return null;
  const H = p.fulcrumHeight;
  const a = p.startAngle * RAD;
  const ballistic = r.ballistic && p.enableRelease ? r.ballistic : null;

  const arcEnd = (ballistic ? p.releaseAngle : maxSwingAngle) * RAD;
  const arc = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = (arcEnd * i) / STEPS;
    arc.push([radius * Math.sin(t), H - radius * Math.cos(t)]);
  }
  const flight = [];
  if (ballistic) {
    const { releaseX, releaseHeight, vx, vy, flightTime } = ballistic;
    for (let i = 0; i <= STEPS; i++) {
      const t = (flightTime * i) / STEPS;
      flight.push([releaseX + vx * t, releaseHeight + vy * t - 0.5 * G * t * t]);
    }
  }

  // The pendulum falls straight down from its apex to the water. Past horizontal the rider keeps rising
  // above the arc end, so the apex is the computed max height. An N/A max height (apex under water, or a
  // counterweight that never drops) draws no drop.
  const end = arc[arc.length - 1];
  const apexY = Number.isFinite(r.maxHeight) ? Math.max(end[1], r.maxHeight) : 0;
  const drop = ballistic || apexY <= 0 ? [] : [[end[0], apexY], [r.landingDistance, 0]];

  const longEnd = [longArm * Math.cos(a), H - longArm * Math.sin(a)];
  const shortEnd = [-shortArm * Math.cos(a), H + shortArm * Math.sin(a)];
  // The short arm swings from its start angle down to vertical, straight below the fulcrum.
  const counterweightArc = [];
  for (let i = 0; i <= STEPS; i++) {
    const phi = a + ((-Math.PI / 2 - a) * i) / STEPS;
    counterweightArc.push(i === STEPS ? [0, H - shortArm] : [-shortArm * Math.cos(phi), H + shortArm * Math.sin(phi)]);
  }
  const rider = [longEnd[0], longEnd[1] - p.slingLength];

  const all = [...arc, ...flight, ...drop, ...counterweightArc, longEnd, shortEnd, rider, [0, H]];
  const xs = all.map((q) => q[0]);
  const ys = all.map((q) => q[1]);
  // A-frame legs stand on the water line, spread by 0.4 x height; the margin covers the thick stroke.
  const leg = Math.max(1.2, H * 0.4);
  const frameLeft = [-leg, 0];
  const frameRight = [leg, 0];
  const frameMargin = 0.5;
  const xMax = Math.max(Math.max(r.landingZone.max, ...xs, longArm) + 1, frameRight[0] + frameMargin);
  const xMin = Math.min(-Math.max(shortArm, 2) - 1.5, frameLeft[0] - frameMargin);
  // Label text scales with the view width; the vertical bounds then make room for it (0.75 em ascent, 0.25 em descent).
  const fontSize = (xMax - xMin) / 38;
  const fulcrumText = `fulcrum ${fmt(H, 'length', system)}`;
  const fulcrumLabel = { x: 0.5, y: H + 0.6, text: fulcrumText };
  // Distance ticks hang below the water line; their labels share the water-line label's row, under the tick ends.
  const tickLength = TICK_EM * fontSize;
  const waterLabel = { x: 0.2, y: -Math.max(0.5, tickLength + 0.75 * fontSize + 0.15), text: 'water line' };
  const yMax = Math.max(H + shortArm * Math.sin(a), H, ...ys, r.maxHeight || 0) + 1,
    yTop = Math.max(yMax, fulcrumLabel.y + 0.75 * fontSize + 0.1);
  const lowest = Math.min(...ys);
  const yMin = Math.min(lowest < -0.4 ? lowest - 0.8 : -1.2, waterLabel.y - 0.25 * fontSize - 0.1);
  // Stroke unit, so lines stay readable at any scale; then the shaded landing-zone strip on the water line (its height
  // grows with wide views) and its label, in metres.
  const strokeUnit = (xMax - xMin) / 220;
  const zoneBand = Math.max(0.35, strokeUnit * 2);
  let zoneLabel = null;
  if (landingKnown(r)) {
    const text = landingZoneLabel(r, system);
    const place = landingLabelPlacement({ left: r.landingZone.min - xMin, right: r.landingZone.max - xMin, width: xMax - xMin, fontSize, text });
    zoneLabel = { x: place.x + xMin, y: zoneBand + 0.25, text, anchor: place.anchor };
  }
  const heightGuides = heightGuidesFor({ xMin, xMax, yMin, yMax: yTop, fontSize }, [fulcrumLabel, zoneLabel].filter(Boolean), system);
  return { xMin, xMax, yMin, yMax: yTop, fontSize, tickLength, fulcrumLabel, waterLabel, strokeUnit, zoneBand, zoneLabel, heightGuides, arc, flight, drop, counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight, H, ballistic: !!ballistic };
}

// Estimated box of a start- or end-anchored label in metres (y up): 0.6 em per character, 0.75 em ascent, 0.25 em descent.
function labelBox({ x, y, text, anchor = 'start' }, fontSize) {
  const width = text.length * fontSize * CHAR_EM;
  const left = anchor === 'end' ? x - width : x;
  return { left, right: left + width, bottom: y - 0.25 * fontSize, top: y + 0.75 * fontSize };
}
const boxesOverlap = (a, b) => a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;

// Faint guides at the max-height band edges (SAFETY_BANDS.maxHeight), in metres above the water. Only a height that
// already lies inside the view gets a guide, so the guides never change the framing. Each label is end-anchored just
// inside the right edge, sitting on its line, else hanging under it; when the view is too short for its font size (the font
// grows with the view width) to stack both labels, it sits just left of the other guide's label instead. A label never leaves the view, dips below the water line (where
// the distance labels are) or touches another label: the fulcrum and landing-zone labels, or the other guide's label.
// When no spot fits (only in extreme wide views) the line is drawn unlabelled (label: null), as distance ticks are.
function heightGuidesFor({ xMin, xMax, yMin, yMax, fontSize: fs }, labels, system) {
  const { caution, danger } = SAFETY_BANDS.maxHeight;
  const taken = labels.map((l) => labelBox(l, fs));
  const guides = [];
  // The higher guide is placed first, so the lower one makes room for it.
  // Line colours match the band highlights; the darker text colours keep the labels readable on the sky.
  for (const [id, y, color, textColor] of [['danger', danger, '#dc2626', '#b91c1c'], ['caution', caution, '#d97706', '#92400e']]) {
    if (!(y >= yMin && y <= yMax)) continue;
    const text = `${id} ${fmt(y, 'length', system)}`;
    const rows = [y + (0.25 + GUIDE_GAP_EM) * fs, y - (0.75 + GUIDE_GAP_EM) * fs];
    const ends = [xMax - GUIDE_INSET_EM * fs, ...guides.filter((g) => g.label).map((g) => labelBox(g.label, fs).left - LABEL_GAP_EM * fs)];
    const candidates = ends.flatMap((x) => rows.map((row) => ({ x, y: row, text, anchor: 'end' })));
    const fits = (label) => {
      const box = labelBox(label, fs);
      return box.left >= xMin && box.bottom >= 0 && box.top <= yMax && !taken.some((t) => boxesOverlap(box, t));
    };
    const label = candidates.find(fits) || null;
    if (label) taken.push(labelBox(label, fs));
    guides.unshift({ id, y, color, textColor, label });
  }
  return guides;
}

// Place the landing-zone label (view coordinates). Start-anchored at the zone's left end when it fits;
// otherwise end-anchored at the zone's right end, and never left of the view. Width is estimated at 0.6 em per character.
export function landingLabelPlacement({ left, right, width, fontSize, text }) {
  const textWidth = text.length * fontSize * CHAR_EM;
  if (left + textWidth <= width) return { x: left, anchor: 'start' };
  if (right - textWidth >= 0) return { x: Math.min(right, width), anchor: 'end' };
  return { x: 0, anchor: 'start' };
}

// Distance scale along the water line: ticks from the base (x = 0) to the view's right edge, positions in metres.
// The step is 1, 2 or 5 x 10^k in display units (m or ft) and gives 3 to 8 ticks; it takes the most ticks, up to 6,
// whose centred labels clear each other, else the fewest. Labels sit in the water-line label's row; a label that would
// leave the view, touch the water-line label or crowd the previous label is dropped and its tick stays unlabelled.
export function distanceTicks(layout, system = 'metric') {
  if (!layout) return [];
  const { xMin, xMax, fontSize: fs, waterLabel } = layout;
  const [unit, factor] = unitFor('length', system);
  const span = xMax * factor;
  if (![xMin, xMax, fs, span].every(Number.isFinite) || span <= 0 || fs <= 0) return [];
  const textWidth = (text) => text.length * fs * CHAR_EM;
  const gap = LABEL_GAP_EM * fs;
  const scale = (m, e) => {
    const count = Math.floor(span / (m * 10 ** e) + 1e-9) + 1;
    // Whole multiples of the step, without binary float noise in the decimals.
    const value = (k) => (e >= 0 ? k * m * 10 ** e : Number(((k * m) / 10 ** -e).toFixed(-e)));
    let widest = 0;
    for (let k = 0; k < count; k++) widest = Math.max(widest, textWidth(`${value(k)} ${unit}`));
    const fits = (m * 10 ** e) / factor >= widest + gap;
    return { count, value, fits };
  };
  const options = [];
  for (let e = Math.floor(Math.log10(span / 8)); e <= Math.ceil(Math.log10(span / 2)); e++) {
    for (const m of [1, 2, 5]) {
      const s = scale(m, e);
      if (s.count >= 3 && s.count <= 8) options.push(s);
    }
  }
  if (!options.length) return [];
  options.sort((a, b) => b.count - a.count);
  const pick = options.find((s) => s.fits && s.count <= 6) || options[options.length - 1];

  const W = xMax - xMin;
  const waterLeft = waterLabel ? waterLabel.x : -Infinity;
  const waterRight = waterLabel ? waterLabel.x + textWidth(waterLabel.text) : -Infinity;
  let lastRight = -Infinity;
  const ticks = [];
  for (let k = 0; k < pick.count; k++) {
    const value = pick.value(k);
    const x = value / factor;
    const text = `${value} ${unit}`;
    const half = textWidth(text) / 2;
    const left = x - xMin - half;
    const right = x - xMin + half;
    const clearsWater = right + gap <= waterLeft || left >= waterRight + gap;
    const labelled = left >= 0 && right <= W && clearsWater && left >= lastRight + gap;
    if (labelled) lastRight = right;
    ticks.push({ x, value, text, labelled });
  }
  return ticks;
}

// Accessible name for the side view. A drawn ballistic flight reports where the rider is released and how high
// the arc peaks; the pendulum reports its drop from the swing apex. Nothing about landing or apex when the landing is unknown.
export function diagramDescription(r, layout, system = 'metric') {
  const known = landingKnown(r);
  const b = layout.ballistic ? r.ballistic : null;
  let text = `Side view: fulcrum ${fmt(layout.H, 'length', system)} high`;
  if (known && b) text += `, released at ${fmt(r.params.releaseAngle, 'deg', system)} from ${fmt(b.releaseHeight, 'length', system)} up, peaking at ${fmt(b.apexHeight, 'length', system)}`;
  if (known) text += `, lands about ${fmt(r.landingDistance, 'length', system)} out`;
  if (layout.drop.length) text += `, dropping ${fmt(layout.drop[0][1], 'length', system)} from the swing apex`;
  return text;
}
