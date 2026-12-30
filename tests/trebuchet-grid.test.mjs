import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PARAMS, SAFETY_BANDS } from '../src/toys/trebuchet/constants.js';
import { diagramLayout, distanceTicks, landingLabelPlacement } from '../src/toys/trebuchet/diagram.js';
import { computeLobber } from '../src/toys/trebuchet/physics.js';
import {
  PARAM_SPECS, bandValueText, clearZoneText, detailRows, energyBudget, energyText, fmt, landingKnown, landingZoneLabel, marginText,
  releaseHint, summaryLine, toDisplay, warningText,
} from '../src/toys/trebuchet/ui.js';

function forEachGridPoint(check) {
  for (const enableRelease of [false, true]) {
    let grid = [{ ...DEFAULT_PARAMS, enableRelease }];
    for (const { key, min, max, ballisticOnly } of PARAM_SPECS) {
      if (ballisticOnly && !enableRelease) continue;
      grid = grid.flatMap((params) =>
        [min, DEFAULT_PARAMS[key], max].map((value) => ({ ...params, [key]: value })));
    }

    for (const params of grid) {
      try {
        check(computeLobber(params));
      } catch (error) {
        error.message = `${error.message}\nGrid inputs: ${JSON.stringify(params)}`;
        throw error;
      }
    }
  }
}

function assertFiniteOrNullFields(record, name) {
  for (const [key, value] of Object.entries(record)) {
    if (value !== null && !Number.isFinite(value)) {
      assert.fail(`${name}.${key} should be finite or null, got ${value}`);
    }
  }
}

test('grid: physics outputs are finite or null and consistent', () => {
  forEachGridPoint((r) => {
    const { geometry, energy, ballistic, landingZone, maxHeight, impactSpeed, peakG, peakGFelt, landingDistance } = r;
    assertFiniteOrNullFields({ maxHeight, impactSpeed, peakG, peakGFelt, landingDistance }, 'result');
    assertFiniteOrNullFields(geometry, 'geometry');
    assertFiniteOrNullFields(energy, 'energy');
    assertFiniteOrNullFields(landingZone, 'landingZone');
    if (ballistic !== null) assertFiniteOrNullFields(ballistic, 'ballistic');

    const { min, max } = landingZone;
    const insideZone = Number.isFinite(min) && Number.isFinite(max) && Number.isFinite(landingDistance)
      && min <= landingDistance && landingDistance <= max;
    assert.ok(insideZone, `landingDistance ${landingDistance} should be inside [${min}, ${max}]`);

    for (const [metric, { value, caution, danger, margin }] of Object.entries(r.bands)) {
      assertFiniteOrNullFields({ value, caution, danger, margin }, `bands.${metric}`);
    }
    for (const { code, values } of r.warnings) assertFiniteOrNullFields(values, code);
    const hasDanger = [...Object.values(r.bands), ...r.warnings].some(({ level }) => level === 'danger');
    assert.equal(r.overall === 'danger', hasDanger, 'overall danger should agree with bands and warnings');
  });
});

test('grid: diagram bounds contain every drawn point', () => {
  forEachGridPoint((r) => {
    const layout = diagramLayout(r);
    assert.ok(layout, 'diagramLayout should return a layout');
    const { xMin, xMax, yMin, yMax, arc, flight, drop, counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight } = layout;
    assert.ok([xMin, xMax, yMin, yMax].every(Number.isFinite), 'diagram bounds should be finite');

    for (const [x, y] of [...arc, ...flight, ...drop, ...counterweightArc, longEnd, shortEnd, rider, frameLeft, frameRight]) {
      if (!(Number.isFinite(x) && Number.isFinite(y) && xMin <= x && x <= xMax && yMin <= y && y <= yMax)) {
        assert.fail(`point (${x}, ${y}) should be inside x=[${xMin}, ${xMax}] and y=[${yMin}, ${yMax}]`);
      }
    }
  });
});

test('grid: landing-zone label fits the view in both unit systems', () => {
  forEachGridPoint((r) => {
    if (!landingKnown(r)) return;
    const { xMin, xMax } = diagramLayout(r);
    const width = xMax - xMin;
    const fontSize = width / 38;
    const left = r.landingZone.min - xMin;
    const right = r.landingZone.max - xMin;

    for (const system of ['metric', 'imperial']) {
      const text = landingZoneLabel(r, system);
      const { x, anchor } = landingLabelPlacement({ left, right, width, fontSize, text });
      const textWidth = text.length * fontSize * 0.6;
      const [start, end] = anchor === 'end' ? [x - textWidth, x] : [x, x + textWidth];
      assert.ok(start >= 0 && end <= width, `${system} label spans [${start}, ${end}] outside [0, ${width}]`);
    }
  });
});

test('grid: drop and flight end at landingDistance', () => {
  forEachGridPoint((r) => {
    const { drop, flight } = diagramLayout(r);
    if (drop.length > 0) {
      assert.deepEqual(drop[1], [r.landingDistance, 0]);
      assert.ok(Math.abs(drop[0][0] - r.landingDistance) <= 1e-9,
        `drop starts at x=${drop[0][0]}, expected ${r.landingDistance}`);
    }
    if (flight.length > 0) {
      const [endX] = flight.at(-1);
      assert.ok(Math.abs(endX - r.landingDistance) <= 1e-6,
        `flight ends at x=${endX}, expected ${r.landingDistance}`);
    }
  });
});

const invalidText = /NaN|undefined|Infinity/;
const bandUnits = { maxHeight: 'length', impactSpeed: 'speed' };

test('grid: readout text never prints NaN/undefined and never reaches an unreached band edge', () => {
  forEachGridPoint((r) => {
    if (r.warnings.some(({ code }) => code === 'release-underground')) {
      assert.equal(landingKnown(r), false, 'a below-water release should have no landing readout');
    }
    if (r.warnings.some(({ code }) => code === 'no-counterweight-drop')) {
      assert.equal(landingKnown(r), false, 'a setup whose counterweight never drops should have no landing readout');
    }
    const budget = energyBudget(r);
    for (const system of ['metric', 'imperial']) {
      assert.doesNotMatch(summaryLine(r, system), invalidText, `${system} summaryLine`);
      assert.doesNotMatch(clearZoneText(r, system), invalidText, `${system} clearZoneText`);
      assert.doesNotMatch(releaseHint(r), invalidText, `${system} releaseHint`);
      assert.doesNotMatch(energyText(budget, r.energy.efficiency, r.energy.potential), invalidText, `${system} energyText`);
      for (const warning of r.warnings) {
        assert.doesNotMatch(warningText(warning, system), invalidText, `${system} warningText for ${warning.code}`);
      }
      for (const { label, text } of detailRows(r, system)) {
        assert.doesNotMatch(label, invalidText, `${system} detailRows label`);
        assert.doesNotMatch(text, invalidText, `${system} detailRows for ${label}`);
      }
      for (const [metric, band] of Object.entries(r.bands)) {
        const valueText = bandValueText(metric, band, system);
        assert.doesNotMatch(valueText, invalidText, `${system} bandValueText for ${metric}`);
        assert.doesNotMatch(marginText(metric, band, system), invalidText, `${system} marginText for ${metric}`);
        if (band.level === 'safe' || band.level === 'caution') {
          const nextEdge = band.level === 'safe' ? band.caution : band.danger;
          const edge = metric === 'peakG' ? nextEdge : toDisplay(nextEdge, bandUnits[metric], system);
          assert.ok(Number.parseFloat(valueText) < edge,
            `${system} ${metric} (${band.level}): ${valueText} should be below ${edge}`);
        }
      }
    }
  });
});

test('grid: printed clear zone never sits inside the computed zone', () => {
  forEachGridPoint((r) => {
    if (!landingKnown(r)) return;
    for (const system of ['metric', 'imperial']) {
      const min = toDisplay(r.landingZone.min, 'length', system);
      const max = toDisplay(r.landingZone.max, 'length', system);
      const [lo, hi] = clearZoneText(r, system).match(/-?\d+(?:\.\d+)?/g).map(Number);
      assert.ok(Number(lo) <= min + 1e-9, `${system} text min ${lo} > ${min}`);
      assert.ok(Number(hi) >= max - 1e-9, `${system} text max ${hi} < ${max}`);
      const [a, b] = landingZoneLabel(r, system).match(/-?\d+(?:\.\d+)?/g).map(Number);
      assert.ok(a <= min + 1e-9, `${system} label min ${a} > ${min}`);
      assert.ok(b >= max - 1e-9, `${system} label max ${b} < ${max}`);
    }
  });
});

test('grid: fulcrum and water-line labels fit the view in both unit systems', () => {
  forEachGridPoint((r) => {
    for (const system of ['metric', 'imperial']) {
      const { xMin, xMax, yMin, yMax, fontSize: fs, fulcrumLabel: f, waterLabel: w } = diagramLayout(r, system);
      const eps = 1e-9;
      const fRight = f.x + f.text.length * fs * 0.6;
      assert.ok(f.x >= xMin - eps && fRight <= xMax + eps, `${system} fulcrum label x ${f.x}..${fRight} outside [${xMin}, ${xMax}]`);
      assert.ok(f.y - 0.25 * fs >= yMin - eps && f.y + 0.75 * fs <= yMax + eps, `${system} fulcrum label y outside [${yMin}, ${yMax}]`);
      const wRight = w.x + w.text.length * fs * 0.6;
      assert.ok(w.x >= xMin - eps && wRight <= xMax + eps, `${system} water label x outside view`);
      assert.ok(w.y + 0.75 * fs < 0 && w.y - 0.25 * fs >= yMin - eps, `${system} water label y ${w.y} not within (${yMin}, 0)`);
    }
  });
});

test('grid: height-guide labels fit the view in both unit systems', () => {
  const eps = 1e-9;
  const { caution, danger } = SAFETY_BANDS.maxHeight;
  // Estimated label box in metres: 0.6 em per character, 0.75 em ascent, 0.25 em descent.
  const box = ({ x, y, text, anchor }, fs) => {
    const w = text.length * fs * 0.6;
    const left = anchor === 'end' ? x - w : x;
    return { left, right: left + w, bottom: y - 0.25 * fs, top: y + 0.75 * fs };
  };
  const overlap = (a, b) => a.left < b.right - eps && b.left < a.right - eps && a.bottom < b.top - eps && b.bottom < a.top - eps;
  let labelled = 0;
  let unlabelled = 0;
  forEachGridPoint((r) => {
    for (const system of ['metric', 'imperial']) {
      const L = diagramLayout(r, system);
      const { xMin, xMax, yMin, yMax, fontSize: fs, fulcrumLabel, zoneLabel, heightGuides } = L;
      const inView = [caution, danger].filter((h) => h >= yMin && h <= yMax);
      assert.deepEqual(heightGuides.map((g) => g.y), inView, `${system}: guides are exactly the band edges inside the view`);
      const others = [box({ ...fulcrumLabel, anchor: 'start' }, fs)];
      if (zoneLabel) others.push(box(zoneLabel, fs));
      for (const g of heightGuides) {
        if (!g.label) { unlabelled++; continue; }
        labelled++;
        const { text, anchor } = g.label;
        assert.equal(text, `${g.id} ${fmt(g.y, 'length', system)}`);
        assert.equal(anchor, 'end');
        const b = box(g.label, fs);
        assert.ok(b.left >= xMin - eps && b.right <= xMax + eps, `${system}: ${text} spans x [${b.left}, ${b.right}] outside [${xMin}, ${xMax}]`);
        assert.ok(b.bottom >= -eps && b.top <= yMax + eps, `${system}: ${text} spans y [${b.bottom}, ${b.top}] outside [0, ${yMax}]`);
        for (const o of others) assert.ok(!overlap(b, o), `${system}: ${text} overlaps another label`);
        others.push(b);
      }
    }
  });
  // A label is left off only in the rare views too wide for it to clear the others.
  assert.ok(unlabelled <= labelled / 1000, `${unlabelled} unlabelled guides vs ${labelled} labelled`);
});

test('grid: distance ticks fit the view and never overlap labels', () => {
  const eps = 1e-9;
  const isNiceStep = (step) => {
    const mantissa = step / 10 ** Math.floor(Math.log10(step) + eps);
    return [1, 2, 5].some((m) => Math.abs(mantissa - m) < 1e-6);
  };
  forEachGridPoint((r) => {
    for (const system of ['metric', 'imperial']) {
      const L = diagramLayout(r, system);
      const { xMin, xMax, yMin, fontSize: fs, tickLength, waterLabel: w } = L;
      const W = xMax - xMin;
      const unit = system === 'metric' ? 'm' : 'ft';
      const factor = toDisplay(1, 'length', system);
      const ticks = distanceTicks(L, system);

      assert.ok(ticks.length >= 3 && ticks.length <= 8, `${system}: ${ticks.length} ticks`);
      assert.equal(ticks[0].x, 0, `${system}: first tick at the base`);
      const step = ticks[1].value - ticks[0].value;
      assert.ok(isNiceStep(step), `${system}: step ${step} is not 1/2/5 x 10^k`);
      ticks.forEach((t, k) => {
        assert.ok(Math.abs(t.value / step - Math.round(t.value / step)) < 1e-6, `${system}: ${t.value} not a multiple of ${step}`);
        assert.ok(Math.abs(t.value - k * step) < 1e-6 * step, `${system}: tick ${k} is ${t.value}, not ${k * step}`);
        assert.ok(Math.abs(t.x * factor - t.value) < 1e-6, `${system}: tick x ${t.x} m does not show ${t.value} ${unit}`);
        assert.ok(t.x >= 0 && t.x <= xMax + eps, `${system}: tick ${t.x} outside [0, ${xMax}]`);
        assert.equal(t.text, `${t.value} ${unit}`);
        assert.doesNotMatch(t.text, /NaN|undefined|Infinity|e[-+]/);
      });
      // The next step would run past the right edge: the ticks reach it.
      assert.ok((ticks.length * step) / factor > xMax - eps, `${system}: ticks stop short of the right edge`);

      // Labels share the water-line label's row: below the tick ends and inside the view.
      assert.ok(w.y + 0.75 * fs <= -tickLength + eps && w.y - 0.25 * fs >= yMin - eps, `${system}: tick label row ${w.y} not below ticks`);
      const spans = ticks.filter((t) => t.labelled).map((t) => {
        const half = (t.text.length * fs * 0.6) / 2;
        return [t.x - xMin - half, t.x - xMin + half, t.text];
      });
      assert.ok(spans.length >= 2, `${system}: only ${spans.length} labelled ticks`);
      const water = [w.x, w.x + w.text.length * fs * 0.6];
      spans.forEach(([a, b, text], i) => {
        assert.ok(a >= -eps && b <= W + eps, `${system}: ${text} spans [${a}, ${b}] outside [0, ${W}]`);
        assert.ok(b <= water[0] || a >= water[1], `${system}: ${text} overlaps the water-line label`);
        if (i) assert.ok(a >= spans[i - 1][1], `${system}: ${text} overlaps ${spans[i - 1][2]}`);
      });
    }
  });
});
