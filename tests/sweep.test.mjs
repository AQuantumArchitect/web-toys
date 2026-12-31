import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeLobber } from '../src/toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, SAFETY_BANDS } from '../src/toys/trebuchet/constants.js';
import { PARAM_SPECS, fromQuery } from '../src/toys/trebuchet/ui.js';
import { crossings, dangerRanges, sweep, sweepLabel } from '../src/toys/trebuchet/sweep.js';

const METRICS = Object.keys(SAFETY_BANDS);
const underground = fromQuery('?fulcrumHeight=1&armLength=12&slingLength=6').params;
const ballistic = { ...DEFAULT_PARAMS, enableRelease: true };
const setups = [['default', DEFAULT_PARAMS], ['ballistic', ballistic], ['underground', underground]];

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
  // Above ~955 kg the pendulum swings past horizontal (a danger design warning), so the label says so too.
  assert.match(metric, /^Impact speed as Counterweight goes from 10 kg to 2000 kg: SAFE at 10 kg, reaches CAUTION near \d+ kg, reaches DANGER near \d+ kg; a danger design warning fires above near \d+ kg\. Current setting 500 kg\.$/);
  const imperial = sweepLabel(points, 'counterWeight', 'impactSpeed', 500, 'imperial');
  assert.match(imperial, /from 22 lb to 4409 lb: SAFE at 22 lb, reaches CAUTION near \d+ lb, reaches DANGER near \d+ lb; a danger design warning fires above near \d+ lb\. Current setting 1102 lb\.$/);
  assert.doesNotMatch(imperial, /kg/);

  // Rider weight brings readouts down: it says so.
  const down = sweepLabel(sweep(DEFAULT_PARAMS, 'projectileWeight', 'impactSpeed'), 'projectileWeight', 'impactSpeed', 50, 'metric');
  assert.match(down, /DANGER at 5 kg, drops to CAUTION near \d+ kg, drops to SAFE near \d+ kg/);

  // No crossing: one band all the way.
  const flat = sweepLabel(sweep(DEFAULT_PARAMS, 'landingZoneMultiplier', 'peakG'), 'landingZoneMultiplier', 'peakG', 1, 'metric');
  assert.match(flat, /stays in one band, SAFE, across the whole range\. /);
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

const dangerCodes = (params) => computeLobber(params).warnings.filter((w) => w.level === 'danger').map((w) => w.code);

test('each sweep point carries exactly the danger warning codes computeLobber raises there', () => {
  let sawDanger = false;
  for (const [name, params] of setups) {
    for (const spec of PARAM_SPECS) {
      for (const metric of METRICS) {
        for (const p of sweep(params, spec.key, metric)) {
          assert.deepEqual(p.danger, dangerCodes({ ...params, [spec.key]: p.x }), `${name} ${spec.key} ${metric} at ${p.x}`);
          if (p.danger.length) sawDanger = true;
        }
      }
    }
  }
  assert.ok(sawDanger, 'some sweep fires a danger warning');
});

test('dangerRanges marks where a danger warning fires, edges at the first point in the new state', () => {
  // Default fulcrum height: the swing hits the ground (and the rider starts underground) below 6.5 m.
  const fulcrum = sweep(DEFAULT_PARAMS, 'fulcrumHeight', 'peakG');
  const low = dangerRanges(fulcrum);
  assert.equal(low.length, 1);
  assert.ok(low[0].fromMin && !low[0].toMax);
  assert.equal(low[0].from, 1);
  assert.ok(low[0].to > 6.5 && low[0].to < 7, `ends near 6.5, got ${low[0].to}`);
  assert.deepEqual(low[0].codes, ['rider-underground', 'swing-ground-collision']);

  // Ballistic release angle: beyond the 62.5° the swing reaches.
  const release = sweep(ballistic, 'releaseAngle', 'peakG');
  const high = dangerRanges(release);
  assert.equal(high.length, 1);
  assert.ok(!high[0].fromMin && high[0].toMax);
  assert.ok(high[0].from > 62.5 && high[0].from < 65, `starts near 62.5, got ${high[0].from}`);
  assert.equal(high[0].to, 90);
  assert.deepEqual(high[0].codes, ['release-beyond-swing']);

  // A range in the middle closes at the first clear point; no danger, no ranges.
  const pts = [0, 1, 2, 3, 4].map((x) => ({ x, value: 1, level: 'safe', danger: x === 1 || x === 2 ? ['a'] : [] }));
  assert.deepEqual(dangerRanges(pts), [{ from: 1, to: 3, fromMin: false, toMax: false, codes: ['a'] }]);
  assert.deepEqual(dangerRanges(sweep(DEFAULT_PARAMS, 'landingZoneMultiplier', 'peakG')), []);

  // Every range sits inside the slider range, in x order, and covers exactly the firing points.
  for (const [name, params] of setups) {
    for (const spec of PARAM_SPECS) {
      const points = sweep(params, spec.key, 'peakG');
      const ranges = dangerRanges(points);
      for (let i = 0; i < ranges.length; i++) {
        const r = ranges[i];
        assert.ok(r.from >= spec.min && r.to <= spec.max && r.from <= r.to, `${name} ${spec.key}`);
        if (i) assert.ok(r.from >= ranges[i - 1].to, `${name} ${spec.key}: in x order`);
      }
      for (const p of points) {
        const inside = ranges.some((r) => p.x >= r.from && (p.x < r.to || (r.toMax && p.x <= r.to)));
        assert.equal(inside, p.danger.length > 0, `${name} ${spec.key} at ${p.x}`);
      }
    }
  }
});

test('sweepLabel names each danger range in the selected units', () => {
  const fulcrum = sweep(DEFAULT_PARAMS, 'fulcrumHeight', 'peakG');
  const fm = sweepLabel(fulcrum, 'fulcrumHeight', 'peakG', 8, 'metric');
  assert.match(fm, /^Peak G as Fulcrum height goes from 1\.0 m to 15\.0 m: stays in one band, SAFE, across the whole range; a danger design warning fires below near 6\.\d m\. Current setting 8\.0 m\.$/);
  const fi = sweepLabel(fulcrum, 'fulcrumHeight', 'peakG', 8, 'imperial');
  assert.match(fi, /a danger design warning fires below near 2[12]\.\d ft\. Current setting 26\.2 ft\.$/);
  assert.doesNotMatch(fi, / m\b/);

  const release = sweep(ballistic, 'releaseAngle', 'peakG');
  for (const system of ['metric', 'imperial']) {
    const text = sweepLabel(release, 'releaseAngle', 'peakG', 45, system);
    assert.match(text, /a danger design warning fires above near 6[2-4]°\. Current setting 45°\.$/, system);
  }

  // Max height over fulcrum height crosses bands and still names the danger range.
  const height = sweepLabel(sweep(DEFAULT_PARAMS, 'fulcrumHeight', 'maxHeight'), 'fulcrumHeight', 'maxHeight', 8, 'metric');
  assert.match(height, /reaches .*; a danger design warning fires below near 6\.\d m\./);

  // Never "stays in one band" without naming a danger range that exists.
  for (const [, params] of setups) {
    for (const spec of PARAM_SPECS) {
      for (const metric of METRICS) {
        const points = sweep(params, spec.key, metric);
        const firing = dangerRanges(points).length > 0;
        for (const system of ['metric', 'imperial']) {
          const text = sweepLabel(points, spec.key, metric, params[spec.key], system);
          assert.doesNotMatch(text, /NaN|undefined|Infinity|null/, `${spec.key} ${metric} ${system}`);
          assert.equal(/a danger design warning fires (below|above|from|across)/.test(text), firing, `${spec.key} ${metric} ${system}`);
        }
      }
    }
  }
});
