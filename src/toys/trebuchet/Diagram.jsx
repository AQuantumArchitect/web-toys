import React from 'react';
import { GUIDE_DASH, diagramDescription, diagramKey, diagramLayout, distanceTicks, splitAtWater } from './diagram.js';

// Side view in metres (y up, flipped on render). Counterweight on the left, rider and landing to the right.
export default function Diagram({ r, system }) {
  const L = diagramLayout(r, system);
  if (!L) return <p className="text-sm text-stone-600">No diagram: this geometry does not compute.</p>;
  const { xMin, xMax, yMin, yMax, arc, flight, drop, counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight, H, fontSize: fs, tickLength, fulcrumLabel, waterLabel, strokeUnit: sw, zoneBand: band, zoneLabel, heightGuides } = L;
  const W = xMax - xMin;
  const Ht = yMax - yMin;
  const X = (x) => x - xMin;
  const Y = (y) => yMax - y;
  const path = (list) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(3)},${Y(y).toFixed(3)}`).join(' ');

  // Markers keep their metre size in normal views and grow with wide ones.
  const cwSize = Math.max(0.8, sw * 4);
  const riderRx = Math.max(0.35, sw * 1.75);
  const riderRy = Math.max(0.18, sw * 0.9);
  const fulcrumR = Math.max(0.18, sw);

  const ticks = distanceTicks(L, system);

  return (
    <>
    <svg viewBox={`0 0 ${W} ${Ht}`} role="img" className="w-full h-auto bg-sky-50 rounded border border-stone-300"
      aria-label={diagramDescription(r, L, system)}>
      <rect x={0} y={Y(0)} width={W} height={yMin * -1} fill="#7dd3fc" />
      <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke="#0369a1" strokeWidth={sw * 2} />
      <text x={waterLabel.x} y={Y(waterLabel.y)} fontSize={fs} fill="#075985">{waterLabel.text}</text>
      {/* distance scale from the base */}
      {ticks.map((t) => (
        <g key={`t${t.value}`} data-tick={t.value}>
          <line x1={X(t.x)} x2={X(t.x)} y1={Y(0)} y2={Y(-tickLength)} stroke="#0369a1" strokeWidth={sw * 1.5} />
          {t.labelled && <text x={X(t.x)} y={Y(waterLabel.y)} fontSize={fs} fill="#075985" textAnchor="middle">{t.text}</text>}
        </g>
      ))}
      {/* faint max-height band edges */}
      {heightGuides.map((g) => (
        <g key={g.id} data-guide={g.id}>
          <line x1={0} x2={W} y1={Y(g.y)} y2={Y(g.y)} stroke={g.color} strokeOpacity="0.6" strokeWidth={sw} strokeDasharray={GUIDE_DASH.map((d) => d * sw).join(' ')} />
          {g.label && <text x={X(g.label.x)} y={Y(g.label.y)} fontSize={fs} fill={g.textColor} textAnchor={g.label.anchor}>{g.label.text}</text>}
        </g>
      ))}
      {zoneLabel && <rect x={X(r.landingZone.min)} y={Y(band)} width={r.landingZone.max - r.landingZone.min} height={band} fill="#f59e0b" fillOpacity="0.55" />}
      {zoneLabel && <text x={X(zoneLabel.x)} y={Y(zoneLabel.y)} fontSize={fs} fill="#92400e" textAnchor={zoneLabel.anchor}>{zoneLabel.text}</text>}
      {/* frame */}
      <path d={`M${X(frameLeft[0])},${Y(frameLeft[1])} L${X(0)},${Y(H)} L${X(frameRight[0])},${Y(frameRight[1])}`} fill="none" stroke="#78716c" strokeWidth={sw * 4} strokeLinejoin="round" />
      <line x1={X(0)} x2={X(0)} y1={Y(0)} y2={Y(H)} stroke="#a8a29e" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 4}`} />
      <text x={X(fulcrumLabel.x)} y={Y(fulcrumLabel.y)} fontSize={fs} fill="#57534e">{fulcrumLabel.text}</text>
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
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-700" aria-label="Diagram key" data-testid="diagram-key">
      {diagramKey(L).map((e) => (
        <li key={e.id} data-key={e.id} className="flex items-center gap-1.5">
          <svg width="28" height="8" viewBox="0 0 28 8" aria-hidden="true" className="shrink-0">
            <line x1="1" x2="27" y1="4" y2="4" stroke={e.color} strokeWidth={e.width * 1.5} strokeDasharray={e.dash ? e.dash.map((d) => d * 1.5).join(' ') : undefined} />
          </svg>
          <span>{e.label}</span>
        </li>
      ))}
    </ul>
    </>
  );
}
