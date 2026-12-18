import { G } from './constants.js';
import { fmt, landingKnown } from './ui.js';

const RAD = Math.PI / 180;
const STEPS = 24;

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
  // above the arc end, so the apex is the computed max height; with the apex under water there is no drop.
  const end = arc[arc.length - 1];
  const apexY = Number.isFinite(r.maxHeight) ? Math.max(end[1], r.maxHeight) : end[1];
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
  const waterLabel = { x: 0.2, y: -Math.max(0.5, 0.75 * fontSize + 0.15), text: 'water line' };
  const yMax = Math.max(H + shortArm * Math.sin(a), H, ...ys, r.maxHeight || 0) + 1,
    yTop = Math.max(yMax, fulcrumLabel.y + 0.75 * fontSize + 0.1);
  const lowest = Math.min(...ys);
  const yMin = Math.min(lowest < -0.4 ? lowest - 0.8 : -1.2, waterLabel.y - 0.25 * fontSize - 0.1);
  return { xMin, xMax, yMin, yMax: yTop, fontSize, fulcrumLabel, waterLabel, arc, flight, drop, counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight, H, ballistic: !!ballistic };
}

// Place the landing-zone label (view coordinates). Start-anchored at the zone's left end when it fits;
// otherwise end-anchored at the zone's right end, and never left of the view. Width is estimated at 0.6 em per character.
export function landingLabelPlacement({ left, right, width, fontSize, text }) {
  const textWidth = text.length * fontSize * 0.6;
  if (left + textWidth <= width) return { x: left, anchor: 'start' };
  if (right - textWidth >= 0) return { x: Math.min(right, width), anchor: 'end' };
  return { x: 0, anchor: 'start' };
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
