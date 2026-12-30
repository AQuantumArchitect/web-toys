import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLobber, classify } from '../src/toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, SAFETY_BANDS, EFFICIENCY, G } from '../src/toys/trebuchet/constants.js';
import { diagramLayout } from '../src/toys/trebuchet/diagram.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('defaults match the spec', () => {
  assert.equal(DEFAULT_PARAMS.landingZoneMultiplier, 1.0);
  assert.equal(DEFAULT_PARAMS.fulcrumHeight, 8);
  assert.equal(DEFAULT_PARAMS.enableRelease, false);
  assert.equal(SAFETY_BANDS.peakG.caution, 3);
});

test('rider energy is the counterweight PE times the efficiency factor', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  near(r.energy.usable, r.energy.potential * EFFICIENCY);
  near(r.geometry.swingRise, r.energy.usable / (DEFAULT_PARAMS.projectileWeight * G));
  near(0.5 * DEFAULT_PARAMS.projectileWeight * r.impactSpeed ** 2, DEFAULT_PARAMS.projectileWeight * G * r.maxHeight);
  assert.ok(r.energy.usable <= r.energy.potential);
});

test('pendulum impact speed is sqrt(2g*maxHeight)', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  near(r.impactSpeed, Math.sqrt(2 * G * r.maxHeight));
});

test('pendulum apex height matches the swing angle', () => {
  for (const params of [DEFAULT_PARAMS, { ...DEFAULT_PARAMS, counterWeight: 250 }]) {
    const { geometry, maxHeight } = computeLobber(params);
    const { radius, swingBottomHeight, maxSwingAngle } = geometry;
    assert.ok(maxSwingAngle < 90);
    const angle = maxSwingAngle * Math.PI / 180;
    const apexHeight = swingBottomHeight + radius * (1 - Math.cos(angle));
    assert.ok(Math.abs(apexHeight - maxHeight) <= 1e-9, `${apexHeight} vs ${maxHeight}`);
  }
});

test('peakG is banded on the felt G', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  assert.equal(r.bands.peakG.value, r.peakGFelt);
  near(r.peakGFelt, r.peakG + 1);
});

test('ballistic release: flat release has ~zero vertical speed, 45 deg has vx = vy', () => {
  const flat = computeLobber({ ...DEFAULT_PARAMS, enableRelease: true, releaseAngle: 0 });
  const b = flat.ballistic;
  const h = flat.geometry.swingBottomHeight;
  near(b.range, b.releaseSpeed * Math.sqrt((2 * h) / G), 1e-6);
  // 45 deg: velocity components equal, so apex rise = v^2/4g
  const r45 = computeLobber({ ...DEFAULT_PARAMS, counterWeight: 1000, enableRelease: true, releaseAngle: 45 });
  assert.ok(r45.ballistic, "45 deg release should be reachable");
  {
    const v = r45.ballistic.releaseSpeed;
    const gain = r45.geometry.radius * (1 - Math.cos(Math.PI / 4));
    near(r45.maxHeight, r45.geometry.swingBottomHeight + gain + (v * v) / 2 / (2 * G), 1e-9);
  }
});

test('band edges: just under is lower band, edge is higher band', () => {
  const cases = { peakG: [2.99, 3.0, 5.0], maxHeight: [4.99, 5.0, 10.0], impactSpeed: [8.99, 9.0, 13.0] };
  for (const [m, [safe, caution, danger]] of Object.entries(cases)) {
    assert.equal(classify(m, safe).level, 'safe', m);
    assert.equal(classify(m, caution).level, 'caution', m);
    assert.equal(classify(m, danger - 0.01).level, 'caution', m);
    assert.equal(classify(m, danger).level, 'danger', m);
  }
  assert.equal(classify('peakG', 6).margin, -1);
});

test('a value at a band edge within float noise takes the higher band', () => {
  assert.equal(classify('maxHeight', 5 - 1e-12).level, 'caution');
  assert.equal(classify('impactSpeed', 13 - 1e-12).level, 'danger');
  assert.equal(computeLobber(DEFAULT_PARAMS).bands.maxHeight.level, 'caution');
  assert.equal(classify('maxHeight', 4.99).level, 'safe');
  assert.equal(classify('impactSpeed', 12.99).level, 'caution');
});

test('short fulcrum triggers ground-collision warning', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, fulcrumHeight: 3 });
  assert.ok(r.warnings.some((w) => w.code === 'swing-ground-collision' && w.level === 'danger'));
  assert.equal(r.overall, 'danger');
});

test('apex under water yields unknown height and impact bands', () => {
  const underground = { fulcrumHeight: 1, armLength: 12, slingLength: 6 };
  const cases = {
    pendulum: underground,
    ballistic: { ...underground, enableRelease: true, releaseAngle: 0 },
    waterline: { fulcrumHeight: 6.5, startAngle: 0 },
  };
  for (const [name, params] of Object.entries(cases)) {
    const r = computeLobber(params);
    assert.equal(r.maxHeight, null, name);
    assert.equal(r.impactSpeed, null, name);
    assert.equal(r.bands.maxHeight.level, 'unknown', name);
    assert.equal(r.bands.impactSpeed.level, 'unknown', name);
    assert.equal(r.overall, 'danger', name);
    assert.ok(Number.isFinite(r.landingDistance), name);
    assert.deepEqual(r.landingZone, { min: r.landingDistance, max: r.landingDistance, halfWidth: 0 }, name);
  }
});

test('zero start angle warns no-counterweight-drop and reports N/A landing', () => {
  const cases = {
    pendulum: { startAngle: 0 },
    ballistic: { startAngle: 0, enableRelease: true, releaseAngle: 0 },
  };
  for (const [name, params] of Object.entries(cases)) {
    const r = computeLobber(params);
    const drop = r.warnings.filter((w) => w.code === 'no-counterweight-drop');
    assert.equal(drop.length, 1, name);
    assert.equal(drop[0].level, 'caution', name);
    assert.deepEqual(drop[0].values, { startAngle: 0 }, name);
    assert.equal(r.energy.potential, 0, name);
    assert.equal(r.maxHeight, null, name);
    assert.equal(r.impactSpeed, null, name);
    assert.equal(r.bands.maxHeight.level, 'unknown', name);
    assert.equal(r.bands.impactSpeed.level, 'unknown', name);
    const layout = diagramLayout(r);
    assert.ok(layout, name);
    assert.equal(layout.zoneLabel, null, name);
    assert.deepEqual(layout.drop, [], name);
  }
  // At the default fulcrum nothing else is wrong, so the setup reads caution rather than SAFE.
  const pendulum = computeLobber(cases.pendulum);
  assert.deepEqual(pendulum.warnings.map((w) => w.code), ['no-counterweight-drop']);
  assert.equal(pendulum.overall, 'caution');
  // A nonzero start angle keeps its results and gets no new warning.
  for (const params of [DEFAULT_PARAMS, { startAngle: 1 }, { startAngle: 1, enableRelease: true, releaseAngle: 0 }]) {
    const r = computeLobber(params);
    assert.ok(!r.warnings.some((w) => w.code === 'no-counterweight-drop'), JSON.stringify(params));
    assert.ok(Number.isFinite(r.maxHeight) && Number.isFinite(r.impactSpeed), JSON.stringify(params));
  }
});

test('ballistic release below the water line yields unknown height and impact bands', () => {
  const r = computeLobber({ fulcrumHeight: 3, counterWeight: 2000, enableRelease: true, releaseAngle: 45 });
  assert.ok(r.warnings.some((w) => w.code === 'release-underground'));
  assert.ok(r.ballistic.apexHeight > 0);
  assert.equal(r.maxHeight, null);
  assert.equal(r.impactSpeed, null);
  assert.equal(r.bands.maxHeight.level, 'unknown');
  assert.equal(r.bands.impactSpeed.level, 'unknown');
  assert.equal(r.overall, 'danger');
  assert.ok(Number.isFinite(r.landingDistance));
  assert.ok(Object.values(r.landingZone).every(Number.isFinite));
  assert.ok(diagramLayout(r));
});

test('pendulum swing past horizontal warns as danger', () => {
  const code = 'swing-past-horizontal';
  const params = { ...DEFAULT_PARAMS, counterWeight: 2000 };
  const r = computeLobber(params);
  const warning = r.warnings.find((w) => w.code === code);
  assert.ok(warning);
  assert.equal(warning.level, 'danger');
  assert.equal(warning.values.radius, 6.5);
  near(warning.values.heightGain, r.energy.usable / (params.projectileWeight * G));
  assert.ok(warning.values.heightGain > warning.values.radius);
  assert.equal(r.geometry.maxSwingAngle, 90);
  assert.ok(!computeLobber(DEFAULT_PARAMS).warnings.some((w) => w.code === code));

  const released = computeLobber({ ...params, enableRelease: true });
  assert.ok(released.ballistic);
  assert.ok(!released.warnings.some((w) => w.code === code));
});

test('swing past horizontal makes the overall rating danger even with caution bands', () => {
  const r = computeLobber({ fulcrumHeight: 4, armLength: 2, slingLength: 0.5, counterWeight: 1000 });
  assert.equal(r.bands.impactSpeed.level, 'caution');
  assert.ok(Object.values(r.bands).every((band) => band.level !== 'danger'));
  assert.deepEqual(r.warnings.map((w) => w.code), ['swing-past-horizontal']);
  assert.equal(r.overall, 'danger');
});

test('ballistic release beyond max swing warns and yields no NaN', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, enableRelease: true, releaseAngle: 170, counterWeight: 20 });
  assert.ok(r.warnings.some((w) => w.code === 'release-beyond-swing'));
  assert.equal(r.ballistic, null);
  for (const v of [r.peakG, r.maxHeight, r.impactSpeed, r.landingDistance, r.landingZone.min, r.landingZone.max]) {
    assert.ok(Number.isFinite(v));
  }
});

test('valid ballistic release returns a trajectory', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, enableRelease: true, releaseAngle: 30 });
  assert.ok(r.ballistic.range > 0 && r.ballistic.flightTime > 0);
  near(r.landingDistance, r.geometry.radius * Math.sin(Math.PI / 6) + r.ballistic.range);
});

test('ballistic landing distance includes the release point offset', () => {
  for (const releaseAngle of [0, 30]) {
    const r = computeLobber({ ...DEFAULT_PARAMS, enableRelease: true, releaseAngle });
    const { releaseX, range, vx, flightTime } = r.ballistic;
    const expectedOffset = r.geometry.radius * Math.sin(releaseAngle * Math.PI / 180);
    near(releaseX, expectedOffset);
    near(range, vx * flightTime);
    near(r.landingDistance, expectedOffset + range);
  }
});

test('ballistic release reports the swing rise, release height and velocity components', () => {
  const params = { ...DEFAULT_PARAMS, enableRelease: true, releaseAngle: 30 };
  const { ballistic, geometry, energy } = computeLobber(params);
  assert.ok(ballistic);
  const { releaseHeight, releaseSpeed, vx, vy } = ballistic;
  const { swingRise, swingBottomHeight, radius } = geometry;
  const angle = params.releaseAngle * Math.PI / 180;
  near(swingRise, energy.usable / (params.projectileWeight * G));
  near(releaseHeight, swingBottomHeight + radius * (1 - Math.cos(angle)));
  near(vx, releaseSpeed * Math.cos(angle));
  near(vy, releaseSpeed * Math.sin(angle));
  near(vx ** 2 + vy ** 2, releaseSpeed ** 2);
});

test('landing zone scales with the multiplier', () => {
  const a = computeLobber({ ...DEFAULT_PARAMS, landingZoneMultiplier: 0.5 });
  const b = computeLobber({ ...DEFAULT_PARAMS, landingZoneMultiplier: 2 });
  near(b.landingZone.halfWidth, a.landingZone.halfWidth * 4);
});

test('garbage input falls back to defaults instead of NaN', () => {
  const r = computeLobber({ armLength: NaN, counterWeight: undefined, enableRelease: 'yes' });
  assert.deepEqual(r.params, DEFAULT_PARAMS);
  assert.ok(Number.isFinite(r.peakG));
});
