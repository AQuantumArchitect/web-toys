import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeLobber } from '../src/toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, SAFETY_BANDS } from '../src/toys/trebuchet/constants.js';
import { PARAM_SPECS, fromQuery } from '../src/toys/trebuchet/ui.js';
import { crossings, dangerRanges, EDGE_TOLERANCE, sweep, sweepLabel } from '../src/toys/trebuchet/sweep.js';

const METRICS = Object.keys(SAFETY_BANDS);
const underground = fromQuery('?fulcrumHeight=1&armLength=12&slingLength=6').params;
const ballistic = { ...DEFAULT_PARAMS, enableRelease: true };
const setups = [['default', DEFAULT_PARAMS], ['ballistic', ballistic], ['underground', underground]];

const rangesFor = (params, key) => dangerRanges(params, key, sweep(params, key, 'peakG'));

// At the defaults the radius is 6.5 m and rise is 0.7 * weight * sin(angle) / 50.
for (const [key, edge] of [
  ['counterWeight', 6.5 * 50 / (0.7 * 0.5)],
  ['startAngle', Math.asin(6.5 / 7) * 180 / Math.PI],
]) {
  test(`${key} hatching starts at the swing limit, never after it`, () => {
    const ranges = rangesFor(DEFAULT_PARAMS, key);
    assert.equal(ranges.length, 1);
    const [{ code, start, end }] = ranges;
    assert.equal(code, 'swing-past-horizontal');
    assert.ok(start <= edge && edge - start <= EDGE_TOLERANCE, `${start} vs ${edge}`);
    assert.equal(end, PARAM_SPECS.find((s) => s.key === key).max);
  });
}

test('a release can dip underground and become unreachable within one sample interval', () => {
  const params = { ...ballistic, releaseAngle: 60, counterWeight: 3.3 * 50 / 0.35, fulcrumHeight: 3.295 };
  const range = rangesFor(params, 'slingLength').find((r) => r.code === 'release-underground');
  assert.ok(range && range.start <= 2.59 && range.end >= 2.6);
  assert.ok(2.59 - range.start <= EDGE_TOLERANCE && range.end - 2.6 <= EDGE_TOLERANCE);
});

test('every design danger is shaded by name, including between sweep samples', () => {
  const seen = new Set();
  for (const enableRelease of [false, true]) {
    for (const fulcrumHeight of [1, 5, 8, 15]) {
      for (const startAngle of [0, 30, 79]) {
        const params = { ...DEFAULT_PARAMS, enableRelease, fulcrumHeight, startAngle };
        for (const { key, min, max } of PARAM_SPECS) {
          const ranges = rangesFor(params, key);
          for (let i = 0; i <= 503; i++) {
            const x = min + (max - min) * i / 503;
            for (const { code, level } of computeLobber({ ...params, [key]: x }).warnings) {
              if (level !== 'danger') continue;
              seen.add(code);
              assert.ok(ranges.some((r) => r.code === code && r.start <= x && x <= r.end),
                `${code} missed at ${key}=${x} for ${JSON.stringify(params)}`);
            }
          }
        }
      }
    }
  }
  assert.equal(seen.size, 5);
});

test('sweep covers every setting from its slider min to max, sorted, with the current value', () => {
  for (const [name, params] of setups) {
    for (const spec of PARAM_SPECS) {
      for (const metric of METRICS) {
        const label = `${name} ${spec.key} ${metric}`;
        const points = sweep(params, spec.key, metric);
        assert.ok(points.length === 41 || points.length === 42, `${label}: count ${points.length}`);
        assert.equal(points[0].x, spec.min, label);
        assert.equal(points.at(-1).x, spec.max, label);
        for (let i = 1; i < points.length; i++) assert.ok(points[i].x > points[i - 1].x, `${label}: sorted, no duplicates`);
        const here = points.find((p) => p.x === params[spec.key]);
        assert.ok(here, `${label}: current value present`);
        assert.equal(here.value, computeLobber(params).bands[metric].value, label);
        assert.equal(here.level, computeLobber(params).bands[metric].level, label);
      }
    }
  }
});

test('sweep honours the samples count and never adds more than the current value', () => {
  for (const samples of [2, 5, 11, 100]) {
    const points = sweep(DEFAULT_PARAMS, 'counterWeight', 'peakG', samples);
    assert.ok(points.length >= samples && points.length <= samples + 1, `samples ${samples}`);
  }
  // 10 kg is the slider min, so it is already a sample.
  const grid = sweep({ ...DEFAULT_PARAMS, counterWeight: 10 }, 'counterWeight', 'peakG', 11);
  assert.equal(grid.length, 11, 'a current value already on the grid is not repeated');
});

test('sweep values are null exactly where the band is unknown', () => {
  let sawUnknown = false;
  let sawKnown = false;
  for (const spec of PARAM_SPECS) {
    for (const metric of METRICS) {
      for (const p of sweep(underground, spec.key, metric)) {
        const band = computeLobber({ ...underground, [spec.key]: p.x }).bands[metric];
        assert.equal(p.value, band.value);
        assert.equal(p.level, band.level);
        assert.equal(p.value === null, p.level === 'unknown', `${spec.key} ${metric} at ${p.x}`);
        if (p.value === null) sawUnknown = true;
        else {
          sawKnown = true;
          assert.ok(Number.isFinite(p.value));
        }
      }
    }
  }
  assert.ok(sawUnknown && sawKnown, 'the underground setup has both known and unknown points');
});

test('sweep rejects unknown settings and readouts', () => {
  assert.throws(() => sweep(DEFAULT_PARAMS, 'nope', 'peakG'));
  assert.throws(() => sweep(DEFAULT_PARAMS, 'counterWeight', 'nope'));
});

test('crossings land between the points either side of each band edge', () => {
  for (const [name, params] of setups) {
    for (const spec of PARAM_SPECS) {
      for (const metric of METRICS) {
        const points = sweep(params, spec.key, metric);
        const cross = crossings(points, metric);
        const changes = points.filter((p, i) => i && p.level !== points[i - 1].level).length;
        assert.ok(cross.length >= changes, `${name} ${spec.key} ${metric}`);
        for (const c of cross) {
          assert.ok(c.x >= spec.min && c.x <= spec.max, `${name} ${spec.key} ${metric}`);
          assert.notEqual(c.from, c.to);
        }
        for (let i = 1; i < cross.length; i++) assert.ok(cross[i].x >= cross[i - 1].x, 'in x order');
      }
    }
  }
  // Default counterweight sweep: impact speed goes SAFE -> CAUTION -> DANGER as the weight rises.
  const cross = crossings(sweep(DEFAULT_PARAMS, 'counterWeight', 'impactSpeed'), 'impactSpeed');
  assert.deepEqual(cross.map((c) => c.to), ['caution', 'danger']);
  for (const c of cross) {
    const v = computeLobber({ ...DEFAULT_PARAMS, counterWeight: c.x }).bands.impactSpeed.value;
    assert.ok(Math.abs(v - SAFETY_BANDS.impactSpeed[c.to]) < 0.2, `edge near ${c.x}`);
  }
});

test('sweepLabel names the range, the readout and each crossing in the selected units', () => {
  const points = sweep(DEFAULT_PARAMS, 'counterWeight', 'impactSpeed');
  const metric = sweepLabel(points, 'counterWeight', 'impactSpeed', 500, 'metric');
  assert.match(metric, /^Impact speed as Counterweight goes from 10 kg to 2000 kg: SAFE at 10 kg, reaches CAUTION near \d+ kg, reaches DANGER near \d+ kg\. Current setting 500 kg\.$/);
  const imperial = sweepLabel(points, 'counterWeight', 'impactSpeed', 500, 'imperial');
  assert.match(imperial, /from 22 lb to 4409 lb: SAFE at 22 lb, reaches CAUTION near \d+ lb, reaches DANGER near \d+ lb\. Current setting 1102 lb\.$/);
  assert.doesNotMatch(imperial, /kg/);

  // Rider weight brings readouts down: it says so.
  const down = sweepLabel(sweep(DEFAULT_PARAMS, 'projectileWeight', 'impactSpeed'), 'projectileWeight', 'impactSpeed', 50, 'metric');
  assert.match(down, /DANGER at 5 kg, drops to CAUTION near \d+ kg, drops to SAFE near \d+ kg/);

  // No crossing: one band all the way.
  const flat = sweepLabel(sweep(DEFAULT_PARAMS, 'landingZoneMultiplier', 'peakG'), 'landingZoneMultiplier', 'peakG', 1, 'metric');
  assert.match(flat, /stays in one band, SAFE, across the whole range/);
  assert.doesNotMatch(flat, /reaches|drops/);

  // Unknown stretches are named as N/A, never as a band.
  const gaps = sweepLabel(sweep(underground, 'counterWeight', 'maxHeight'), 'counterWeight', 'maxHeight', underground.counterWeight, 'metric');
  assert.match(gaps, /N\/A at 10 kg, SAFE from near \d+ kg/);

  for (const [, params] of setups) {
    for (const spec of PARAM_SPECS) {
      for (const metric of METRICS) {
        for (const system of ['metric', 'imperial']) {
          const text = sweepLabel(sweep(params, spec.key, metric), spec.key, metric, params[spec.key], system);
          assert.doesNotMatch(text, /NaN|undefined|Infinity|null/, `${spec.key} ${metric} ${system}`);
        }
      }
    }
  }
});
