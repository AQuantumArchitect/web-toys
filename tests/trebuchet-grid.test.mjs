import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PARAMS } from '../src/toys/trebuchet/constants.js';
import { diagramLayout, landingLabelPlacement } from '../src/toys/trebuchet/diagram.js';
import { computeLobber } from '../src/toys/trebuchet/physics.js';
import {
  PARAM_SPECS, bandValueText, clearZoneText, detailRows, energyBudget, energyText, landingKnown, landingZoneLabel, marginText,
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
    const budget = energyBudget(r);
    for (const system of ['metric', 'imperial']) {
      assert.doesNotMatch(summaryLine(r, system), invalidText, `${system} summaryLine`);
      assert.doesNotMatch(clearZoneText(r, system), invalidText, `${system} clearZoneText`);
      assert.doesNotMatch(releaseHint(r), invalidText, `${system} releaseHint`);
      assert.doesNotMatch(energyText(budget, r.energy.efficiency), invalidText, `${system} energyText`);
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
