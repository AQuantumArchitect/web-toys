import React from 'react';
import { fmt, landingKnown } from './ui.js';
import { diagramLayout, landingLabelPlacement, splitAtWater } from './diagram.js';

// Side view in metres (y up, flipped on render). Counterweight on the left, rider and landing to the right.
export default function Diagram({ r, system }) {
  const L = diagramLayout(r);
  if (!L) return <p className="text-sm text-stone-600">No diagram: this geometry does not compute.</p>;
  const { xMin, xMax, yMin, yMax, arc, flight, drop, counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight, H } = L;
  const W = xMax - xMin;
  const Ht = yMax - yMin;
  const X = (x) => x - xMin;
  const Y = (y) => yMax - y;
  const path = (list) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(3)},${Y(y).toFixed(3)}`).join(' ');

  const sw = W / 220; // stroke unit so lines stay readable at any scale
  const fs = W / 38;
  // Markers keep their metre size in normal views and grow with wide ones.
  const cwSize = Math.max(0.8, sw * 4);
  const riderRx = Math.max(0.35, sw * 1.75);
  const riderRy = Math.max(0.18, sw * 0.9);
  const fulcrumR = Math.max(0.18, sw);
  const band = Math.max(0.35, sw * 2);

  const known = landingKnown(r);
  const zoneText = `landing zone ${fmt(r.landingZone.min, 'length', system, 0)}–${fmt(r.landingZone.max, 'length', system, 0)}`;
  const zoneLabel = known && landingLabelPlacement({ left: X(r.landingZone.min), right: X(r.landingZone.max), width: W, fontSize: fs, text: zoneText });

  return (
    <svg viewBox={`0 0 ${W} ${Ht}`} role="img" className="w-full h-auto bg-sky-50 rounded border border-stone-300"
      aria-label={`Side view: fulcrum ${fmt(H, 'length', system)} high${known ? `, lands about ${fmt(r.landingDistance, 'length', system)} out` : ''}${drop.length ? `, dropping ${fmt(drop[0][1], 'length', system)} from the swing apex` : ''}`}>
      <rect x={0} y={Y(0)} width={W} height={yMin * -1} fill="#7dd3fc" />
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="#0369a1" strokeWidth={sw * 2} />
      <text x={0.2} y={Y(-0.5)} fontSize={fs} fill="#075985">water line</text>
      {known && <rect x={X(r.landingZone.min)} y={Y(band)} width={r.landingZone.max - r.landingZone.min} height={band} fill="#f59e0b" fillOpacity="0.55" />}
      {known && <text x={zoneLabel.x} y={Y(band + 0.25)} fontSize={fs} fill="#92400e" textAnchor={zoneLabel.anchor}>{zoneText}</text>}
      {/* frame */}
      <path d={`M${X(frameLeft[0])},${Y(frameLeft[1])} L${X(0)},${Y(H)} L${X(frameRight[0])},${Y(frameRight[1])}`} fill="none" stroke="#78716c" strokeWidth={sw * 4} strokeLinejoin="round" />
      <line x1={X(0)} x2={X(0)} y1={Y(0)} y2={Y(H)} stroke="#a8a29e" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 4}`} />
      <text x={X(0) + 0.5} y={Y(H + 0.6)} fontSize={fs} fill="#57534e">fulcrum {fmt(H, 'length', system)}</text>
      {/* rider path */}
      {splitAtWater(arc).map((run, i) => (
        <path key={`a${i}`} d={path(run.points)} fill="none" stroke={run.below ? '#dc2626' : '#a16207'} strokeWidth={sw * (run.below ? 3 : 2)} strokeDasharray={`${sw * 5} ${sw * 4}`} data-danger={run.below || undefined} />
      ))}
      {splitAtWater(flight).map((run, i) => (
        <path key={`f${i}`} d={path(run.points)} fill="none" stroke={run.below ? '#dc2626' : '#a16207'} strokeWidth={sw * (run.below ? 3 : 2)} data-danger={run.below || undefined} />
      ))}
      {splitAtWater(drop).map((run, i) => (
        <path key={`d${i}`} d={path(run.points)} fill="none" stroke={run.below ? '#dc2626' : '#a16207'} strokeWidth={sw * (run.below ? 3 : 2)} strokeDasharray={`${sw * 2} ${sw * 2}`} data-drop="" data-danger={run.below || undefined} />
      ))}
      {/* counterweight swing */}
      {splitAtWater(counterweightArc).map((run, i) => (
        <path key={`c${i}`} d={path(run.points)} fill="none" stroke={run.below ? '#dc2626' : '#78716c'} strokeWidth={sw * (run.below ? 2 : 1)} strokeDasharray={`${sw * 3} ${sw * 3}`} data-counterweight="" data-danger={run.below || undefined} />
      ))}
      {/* arm, counterweight, sling, rider */}
      <line x1={X(shortEnd[0])} y1={Y(shortEnd[1])} x2={X(longEnd[0])} y2={Y(longEnd[1])} stroke="#44403c" strokeWidth={sw * 5} strokeLinecap="round" />
      <rect x={X(shortEnd[0]) - cwSize / 2} y={Y(shortEnd[1]) - cwSize / 8} width={cwSize} height={cwSize} fill="#57534e" />
      <line x1={X(longEnd[0])} y1={Y(longEnd[1])} x2={X(rider[0])} y2={Y(rider[1])} stroke="#b45309" strokeWidth={sw * 2} />
      <ellipse cx={X(rider[0])} cy={Y(rider[1])} rx={riderRx} ry={riderRy} fill="#b45309" />
      <circle cx={X(0)} cy={Y(H)} r={fulcrumR} fill="#292524" />
    </svg>
  );
}
