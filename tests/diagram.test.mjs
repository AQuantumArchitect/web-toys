import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLobber } from '../src/toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, SAFETY_BANDS } from '../src/toys/trebuchet/constants.js';
import { fmt, fromQuery, landingZoneLabel } from '../src/toys/trebuchet/ui.js';
import { diagramDescription, diagramKey, diagramLayout, distanceTicks, landingLabelPlacement, splitAtWater } from '../src/toys/trebuchet/diagram.js';

const cases = {
  default: '',
  underground: '?fulcrumHeight=1&armLength=12&slingLength=6',
  tallFulcrum: '?fulcrumHeight=15',
  tallShortArm: '?fulcrumHeight=15&armLength=1',
  highApex: '?enableRelease=1&counterWeight=2000&startAngle=80',
  pastHorizontal: '?counterWeight=2000',
};
const layout = (q) => {
  const r = computeLobber(fromQuery(q).params);
  return { r, L: diagramLayout(r) };
};

test('bounds are finite and contain every drawn point', () => {
  for (const [name, q] of Object.entries(cases)) {
    const { L } = layout(q);
    for (const k of ['xMin', 'xMax', 'yMin', 'yMax']) assert.ok(Number.isFinite(L[k]), `${name} ${k}`);
    for (const [x, y] of [...L.arc, ...L.flight, ...L.drop, ...L.counterweightArc, L.longEnd, L.shortEnd, L.rider, L.frameLeft, L.frameRight]) {
      assert.ok(x >= L.xMin && x <= L.xMax, `${name} x ${x}`);
      assert.ok(y >= L.yMin && y <= L.yMax, `${name} y ${y}`);
    }
  }
});

test('counterweight arc ends straight below the fulcrum at fulcrumHeight - shortArm', () => {
  for (const q of Object.values(cases)) {
    const { r, L } = layout(q);
    assert.deepEqual(L.counterweightArc[0], L.shortEnd);
    const [x, y] = L.counterweightArc.at(-1);
    assert.equal(x, 0);
    assert.ok(Math.abs(y - (r.params.fulcrumHeight - r.geometry.shortArm)) < 1e-9);
    for (const [px, py] of L.counterweightArc) {
      assert.ok(Math.abs(Math.hypot(px, py - r.params.fulcrumHeight) - r.geometry.shortArm) < 1e-9);
    }
  }
});

test('underground swing bottom is inside the view', () => {
  const { r, L } = layout(cases.underground);
  assert.ok(L.yMin < -10);
  assert.ok(L.yMin <= r.params.fulcrumHeight - r.geometry.radius);
});

test('ballistic apex is inside the view', () => {
  const { r, L } = layout(cases.highApex);
  assert.ok(r.maxHeight > 11);
  assert.ok(L.yMax >= r.maxHeight);
});

test('ballistic flight ends at landingDistance inside the shaded zone', () => {
  const { r, L } = layout('?enableRelease=1&releaseAngle=30&landingZoneMultiplier=0.5');
  const [endX] = L.flight.at(-1);
  const { min, max } = r.landingZone;
  assert.ok(Math.abs(endX - r.landingDistance) < 1e-6);
  assert.ok(endX >= min && endX <= max);
  assert.ok(Math.abs((min + max) / 2 - r.landingDistance) < 1e-6);
});

test('default view keeps the old floor', () => {
  assert.equal(layout(cases.default).L.yMin, -1.2);
});

test('splitAtWater separates below-water runs', () => {
  const runs = splitAtWater([[0, 1], [1, -1], [2, -1], [3, 1]]);
  assert.deepEqual(runs.map((x) => x.below), [false, true, false]);
  assert.equal(runs[0].points.at(-1)[1], 0);
});


test('pendulum layout ends in a vertical drop to the water', () => {
  const { r, L } = layout(cases.default);
  assert.equal(L.drop.length, 2);
  assert.deepEqual(L.drop[0], L.arc.at(-1));
  assert.deepEqual(L.drop[1], [r.landingDistance, 0]);
  assert.ok(Math.abs(L.drop[0][0] - r.landingDistance) < 1e-9);
});

test('drop is present exactly when no ballistic flight is drawn', () => {
  for (const q of ['', '?enableRelease=1', '?enableRelease=1&counterWeight=1000&releaseAngle=30', '?enableRelease=1&releaseAngle=90&counterWeight=10']) {
    const { L } = layout(q);
    assert.equal(L.drop.length > 0, L.flight.length === 0, q);
  }
  // Exception: a swing apex under water has nothing to drop from.
  const { L } = layout(cases.underground);
  assert.equal(L.flight.length, 0);
  assert.equal(L.drop.length, 0);
});

test('past-horizontal pendulum drops from the computed max height', () => {
  const { r, L } = layout(cases.pastHorizontal);
  assert.ok(r.maxHeight > r.params.fulcrumHeight + 1);
  assert.ok(Math.abs(L.drop[0][1] - r.maxHeight) < 1e-6);
  assert.ok(Math.abs(L.drop[0][0] - r.landingDistance) < 1e-6);
});

test('no drop when the swing apex is under water', () => {
  assert.equal(layout(cases.underground).L.drop.length, 0);
});

test('landing-zone label stays inside the view', () => {
  const example = '?enableRelease=1&counterWeight=2000&releaseAngle=10&landingZoneMultiplier=0.5';
  const queries = { default: '', highApex: cases.highApex, example, 'example imperial': `${example}&u=imp` };
  for (const [name, q] of Object.entries(queries)) {
    const parsed = fromQuery(q);
    const r = computeLobber(parsed.params);
    const L = diagramLayout(r);
    const W = L.xMax - L.xMin;
    const fontSize = W / 38;
    const text = landingZoneLabel(r, parsed.system);
    const p = landingLabelPlacement({ left: r.landingZone.min - L.xMin, right: r.landingZone.max - L.xMin, width: W, fontSize, text });
    const w = text.length * fontSize * 0.6;
    const [a, b] = p.anchor === 'end' ? [p.x - w, p.x] : [p.x, p.x + w];
    assert.ok(a >= -1e-9 && b <= W + 1e-9, `${name} label ${a}..${b} in 0..${W}`);
  }
  const d = layout(cases.default).r;
  const p = landingLabelPlacement({ left: d.landingZone.min + 4, right: d.landingZone.max + 4, width: 100, fontSize: 1, text: 'x' });
  assert.deepEqual(p, { x: d.landingZone.min + 4, anchor: 'start' });
});

test('landing-zone label rounds outward', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  assert.equal(landingZoneLabel(r, 'metric'), 'landing zone 0 m\u201311 m');
  assert.equal(landingZoneLabel(r, 'imperial'), 'landing zone 2 ft\u201336 ft');
  const small = { landingZone: { min: 0.3, max: 4.2 } };
  assert.equal(landingZoneLabel(small, 'metric'), 'landing zone 0 m\u20135 m');
});

test('wide pendulum view makes room for the fulcrum and water-line labels', () => {
  const q = '?fulcrumHeight=15&armLength=1&armRatio=8&counterWeight=2000&projectileWeight=120&slingLength=0.5&startAngle=30&landingZoneMultiplier=2';
  const r = computeLobber(fromQuery(q).params);
  const L = diagramLayout(r);
  const fs = (L.xMax - L.xMin) / 38;
  assert.equal(L.fontSize, fs);
  assert.ok(L.fulcrumLabel.y + 0.75 * fs <= L.yMax, 'fulcrum label ascent inside the view');
  assert.ok(L.waterLabel.y + 0.75 * fs < 0, 'water label sits below the water line');
  assert.ok(L.waterLabel.y - 0.25 * fs >= L.yMin, 'water label descent inside the view');
});

test('distance ticks: round steps from the base, labels dropped where they would collide', () => {
  const ticks = (q) => {
    const { params, system } = fromQuery(q);
    return distanceTicks(diagramLayout(computeLobber(params), system), system);
  };
  const shown = (list) => list.map((t) => (t.labelled ? t.text : `(${t.text})`));
  assert.deepEqual(shown(ticks('')), ['0 m', '2 m', '4 m', '6 m', '8 m', '10 m']);
  assert.deepEqual(shown(ticks('?u=imp')), ['0 ft', '10 ft', '20 ft', '30 ft']);
  assert.ok(Math.abs(ticks('?u=imp')[1].x - 3.048) < 1e-3, '10 ft sits at 3.048 m');
  // In the wider ballistic view the base label would touch the water-line label, so only its tick is drawn.
  assert.deepEqual(shown(ticks('?u=imp&enableRelease=1&counterWeight=1000&releaseAngle=30')), ['(0 ft)', '20 ft', '40 ft', '60 ft']);
  // Decimal steps print without float noise.
  const L = { xMin: -0.5, xMax: 1.05, fontSize: 0.02, waterLabel: { x: 0, y: -0.1, text: 'water line' } };
  assert.deepEqual(distanceTicks(L, 'metric').map((t) => t.text), ['0 m', '0.2 m', '0.4 m', '0.6 m', '0.8 m', '1 m']);
  assert.deepEqual(distanceTicks(null), []);
});

test('diagramDescription: pendulum, ballistic, fallback and unknown landings', () => {
  const describe = (q) => {
    const { params, system } = fromQuery(q);
    const r = computeLobber(params);
    return diagramDescription(r, diagramLayout(r, system), system);
  };
  const pendulum = describe('');
  assert.match(pendulum, /^Side view: fulcrum [\d.]+ m high, lands about [\d.]+ m out, dropping [\d.]+ m from the swing apex$/);
  const ballistic = '?enableRelease=1&counterWeight=1000&releaseAngle=30';
  const metric = describe(ballistic);
  assert.match(metric, /released at 30\.0° from [\d.-]+ m up, peaking at [\d.]+ m, lands about [\d.]+ m out$/);
  assert.doesNotMatch(metric, /dropping/);
  const imperial = describe(`${ballistic}&u=imp`);
  assert.match(imperial, /released at 30\.0° from [\d.-]+ ft up, peaking at [\d.]+ ft, lands about [\d.]+ ft out$/);
  const fallback = describe('?enableRelease=1&releaseAngle=90');
  assert.match(fallback, /dropping [\d.]+ m from the swing apex/);
  assert.doesNotMatch(fallback, /released at|peaking/);
  const underground = describe(cases.underground);
  assert.doesNotMatch(underground, /lands|peaking|released/);
  for (const q of [...Object.values(cases), ballistic]) for (const u of ['', '&u=imp']) assert.doesNotMatch(describe(q + (q ? u : u.replace('&', '?'))), /NaN|undefined|Infinity/);
});

test('diagram key lists only what is drawn', () => {
  const ids = (q) => diagramKey(layout(q).L).map((e) => e.id);
  assert.deepEqual(ids(''), ['arc', 'drop', 'counterweight', 'guide']);
  assert.deepEqual(ids('?enableRelease=1&counterWeight=1000&releaseAngle=30'), ['arc', 'flight', 'counterweight', 'guide']);
  assert.deepEqual(ids('?fulcrumHeight=3&armLength=12&armRatio=1.5'), ['arc', 'drop', 'counterweight', 'below', 'guide']);
  assert.deepEqual(ids('?fulcrumHeight=1&armLength=12&slingLength=6'), ['arc', 'counterweight', 'below']);
});

test('diagram key lists the band-edge guide only when drawn', () => {
  for (const [name, q] of Object.entries(cases)) {
    const { L } = layout(q);
    const entry = diagramKey(L).find((e) => e.id === 'guide');
    assert.equal(!!entry, L.heightGuides.length > 0, name);
    if (entry) {
      assert.equal(entry.label, 'Max-height band edge');
      assert.equal(entry.color, L.heightGuides[0].color);
    }
  }
  // The underground swing tops out under 5 m, so no guide and no key entry.
  assert.deepEqual(layout(cases.underground).L.heightGuides, []);
});

test('height guides sit at the band edges and only inside the view', () => {
  const { caution, danger } = SAFETY_BANDS.maxHeight;
  const drawn = (L) => L.heightGuides.map((g) => [g.id, g.y]);
  const expected = {
    default: [['caution', caution]],
    highApex: [['caution', caution], ['danger', danger]],
    tallFulcrum: [['caution', caution], ['danger', danger]],
    underground: [],
  };
  for (const [name, want] of Object.entries(expected)) {
    const { L } = layout(cases[name]);
    assert.deepEqual(drawn(L), want, name);
    for (const g of L.heightGuides) {
      assert.ok(g.y >= L.yMin && g.y <= L.yMax, `${name} ${g.id} at ${g.y} inside [${L.yMin}, ${L.yMax}]`);
      assert.equal(g.label.anchor, 'end');
      assert.ok(g.label.x <= L.xMax, `${name} ${g.id} label ends inside the right edge`);
    }
    // Every band edge inside the view is drawn.
    assert.equal(L.heightGuides.length, [caution, danger].filter((h) => h >= L.yMin && h <= L.yMax).length, name);
  }
  assert.ok(layout(cases.default).L.yMax < danger, 'default view tops out below 10 m');
  assert.ok(layout(cases.highApex).r.maxHeight > 11);

  // Labels in the selected units, formatted like every other length.
  const labels = (q) => {
    const { params, system } = fromQuery(q);
    return diagramLayout(computeLobber(params), system).heightGuides.map((g) => g.label.text);
  };
  assert.deepEqual(labels(''), ['caution 5.0 m']);
  assert.deepEqual(labels('?u=imp'), ['caution 16.4 ft']);
  assert.deepEqual(labels(`${cases.highApex}&u=imp`), ['caution 16.4 ft', 'danger 32.8 ft']);
  assert.deepEqual(labels(cases.highApex), ['caution 5.0 m', 'danger 10.0 m']);
});
