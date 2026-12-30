// Kid Lobber physics: pure functions, no UI, no string formatting.
// Port of docs/reference/trebuchet-rev3-luke-2025-07-30.jsx. Simplified toy model, not engineering.
import { G, EFFICIENCY, ARM_MASS_PER_METRE, DEFAULT_PARAMS, SAFETY_BANDS } from './constants.js';

const RAD = Math.PI / 180;
const BAND_EDGE_TOLERANCE = 1e-9;
const finite = (x) => (Number.isFinite(x) ? x : null);

function sanitize(input = {}) {
  const p = { ...DEFAULT_PARAMS };
  for (const key of Object.keys(DEFAULT_PARAMS)) {
    if (key === 'enableRelease') p[key] = input[key] === true;
    else if (Number.isFinite(input[key])) p[key] = input[key];
  }
  return p;
}

export function classify(metric, value) {
  const { caution, danger } = SAFETY_BANDS[metric];
  if (!Number.isFinite(value)) return { value: null, level: 'unknown', caution, danger, margin: null };
  const belowEdge = (edge) => value < edge - edge * BAND_EDGE_TOLERANCE;
  const level = belowEdge(caution) ? 'safe' : belowEdge(danger) ? 'caution' : 'danger';
  // margin: distance below the danger limit (negative once you are over it)
  return { value, level, caution, danger, margin: danger - value };
}

export function computeLobber(params) {
  const p = sanitize(params);
  const warnings = [];
  const warn = (level, code, values) => warnings.push({ level, code, values });

  // --- Geometry & mass ---
  const longArm = (p.armLength * p.armRatio) / (p.armRatio + 1);
  const shortArm = p.armLength - longArm;
  const radius = longArm + p.slingLength; // fulcrum to rider
  const armMass = p.armLength * ARM_MASS_PER_METRE; // heuristic

  // --- Energy ---
  const startRad = p.startAngle * RAD;
  const dropHeight = shortArm * Math.sin(startRad);
  const potentialEnergy = p.counterWeight * G * dropHeight;
  const usableEnergy = potentialEnergy * EFFICIENCY; // heuristic efficiency
  const riderStartHeight = p.fulcrumHeight - longArm * Math.sin(startRad) - p.slingLength;

  // --- Rotational dynamics ---
  const inertia =
    (1 / 3) * armMass * p.armLength ** 2 + p.counterWeight * shortArm ** 2 + p.projectileWeight * radius ** 2;
  // Heuristic (as in the 2025 calculator): peak speed/g use the full PE, swing height uses usable energy.
  const omegaMax = Math.sqrt((2 * potentialEnergy) / inertia);
  const maxSpeed = omegaMax * radius;
  const centripetalG = maxSpeed ** 2 / radius / G;
  // Heuristic: peak g is centripetal only; a rider at the bottom of the swing also feels +1 g of gravity.
  const feltG = centripetalG + 1;

  // --- Swing ---
  const heightGain = usableEnergy / (p.projectileWeight * G);
  const swingBottom = p.fulcrumHeight - radius;
  // Intentional departure from the 2025 reference, which used asin: pendulum rise is r * (1 - cos(angle)).
  const maxSwingAngle = Math.acos(Math.max(0, 1 - heightGain / radius)) / RAD;

  if (riderStartHeight <= 0)
    warn('danger', 'rider-underground', { height: riderStartHeight });
  if (swingBottom <= 0)
    warn('danger', 'swing-ground-collision', { height: swingBottom });
  if (!p.enableRelease && heightGain > radius)
    warn('danger', 'swing-past-horizontal', { heightGain, radius });
  const counterweightClearance = p.fulcrumHeight - shortArm;
  if (counterweightClearance <= 0)
    warn('caution', 'counterweight-ground-collision', { clearance: counterweightClearance });
  // No counterweight drop (e.g. a 0° start): nothing moves, so there is no launch or landing to report.
  const noDrop = !(potentialEnergy > 0);
  if (noDrop)
    warn('caution', 'no-counterweight-drop', { startAngle: p.startAngle });

  let ballistic = null;
  let maxHeight = swingBottom + heightGain;
  // Intentional departure from the 2025 reference: the pendulum lands at the apex, so the rider
  // falls from maxHeight above the water, not heightGain above the swing bottom.
  let impactSpeed = Math.sqrt(2 * G * Math.max(0, maxHeight));
  let landingDistance = radius * Math.sin(maxSwingAngle * RAD);

  if (p.enableRelease && p.releaseAngle > maxSwingAngle) {
    warn('danger', 'release-beyond-swing', { releaseAngle: p.releaseAngle, maxSwingAngle });
  } else if (p.enableRelease) {
    const a = p.releaseAngle * RAD;
    const releaseX = radius * Math.sin(a);
    const gain = radius * (1 - Math.cos(a));
    const releaseHeight = swingBottom + gain;
    if (releaseHeight < 0) warn('danger', 'release-underground', { height: releaseHeight });

    const ke = 0.5 * inertia * omegaMax ** 2 - p.projectileWeight * G * gain;
    const releaseSpeed = Math.sqrt(Math.max(0, (2 * ke) / inertia)) * radius;
    // Intentional departure from the 2025 reference, which had these swapped: releaseAngle is measured
    // from the downward vertical (as in `gain` above), so tangential velocity is cos(a) horizontal, sin(a) vertical.
    const vx = releaseSpeed * Math.cos(a);
    const vy = releaseSpeed * Math.sin(a);
    const vyImpact = Math.sqrt(vy ** 2 + 2 * G * Math.max(0, releaseHeight));
    const flightTime = (vy + vyImpact) / G;
    maxHeight = releaseHeight + vy ** 2 / (2 * G);
    impactSpeed = Math.sqrt(vx ** 2 + vyImpact ** 2);
    const range = vx * flightTime;
    landingDistance = releaseX + range;
    ballistic = { releaseX, releaseHeight, releaseSpeed, vx, vy, range, apexHeight: maxHeight, flightTime };
  }

  const halfWidth = Math.max(0, maxHeight) * p.landingZoneMultiplier;
  // Keep the diagram geometry when the apex does not clear the water, the release is below it,
  // or the counterweight never drops (nothing launches).
  if (noDrop || maxHeight <= 0 || ballistic?.releaseHeight < 0) {
    maxHeight = null;
    impactSpeed = null;
  }
  const bands = {
    // Intentional departure from the reference: band the felt G (centripetal + 1 g), what a rider feels.
    peakG: classify('peakG', feltG),
    maxHeight: classify('maxHeight', maxHeight),
    impactSpeed: classify('impactSpeed', impactSpeed),
  };
  const levels = [...Object.values(bands).map((b) => b.level), ...warnings.map((w) => w.level)];
  const overall = levels.includes('danger') ? 'danger' : levels.includes('caution') ? 'caution' : levels.includes('unknown') ? 'unknown' : 'safe';

  return {
    params: p,
    geometry: { longArm: finite(longArm), shortArm: finite(shortArm), radius: finite(radius), armMass, riderStartHeight: finite(riderStartHeight), swingBottomHeight: finite(swingBottom), swingRise: finite(heightGain), maxSwingAngle: finite(maxSwingAngle) },
    energy: { potential: finite(potentialEnergy), usable: finite(usableEnergy), efficiency: EFFICIENCY, inertia: finite(inertia), omegaMax: finite(omegaMax), maxSpeed: finite(maxSpeed) },
    peakG: finite(centripetalG),
    peakGFelt: finite(feltG), // centripetal + 1 g of gravity at the bottom
    maxHeight: finite(maxHeight),
    impactSpeed: finite(impactSpeed),
    landingDistance: finite(landingDistance),
    landingZone: { min: finite(Math.max(0, landingDistance - halfWidth)), max: finite(landingDistance + halfWidth), halfWidth: finite(halfWidth) },
    ballistic: ballistic && Object.fromEntries(Object.entries(ballistic).map(([k, v]) => [k, finite(v)])),
    warnings,
    bands,
    overall,
  };
}

export { DEFAULT_PARAMS, SAFETY_BANDS };
