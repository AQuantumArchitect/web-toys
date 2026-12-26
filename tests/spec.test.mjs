import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARM_MASS_PER_METRE, DEFAULT_PARAMS, EFFICIENCY, SAFETY_BANDS } from '../src/toys/trebuchet/constants.js';
import { PARAM_SPECS } from '../src/toys/trebuchet/ui.js';

const spec = readFileSync(new URL('../docs/SPEC-trebuchet.md', import.meta.url), 'utf8');

function tableRows(heading) {
  const section = spec.split(/^## /m).find((part) => part.startsWith(heading));
  assert.ok(section, `Missing spec section: ${heading}`);
  return section.split(/\r?\n/).filter((line) => line.startsWith('|')).slice(2)
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
}

test('spec input defaults match DEFAULT_PARAMS', () => {
  const keys = [];
  for (const [label, value] of tableRows('Inputs')) {
    const key = label.replace(/ \(rider\)$/, '');
    const message = `Inputs: ${label} vs DEFAULT_PARAMS.${key}`;
    assert.match(value, /^(?:true|false|-?\d+(?:\.\d+)?)$/, message);
    assert.equal(JSON.parse(value), DEFAULT_PARAMS[key], message);
    keys.push(key);
  }
  // The multiplier is documented in the note below the table.
  const expected = Object.keys(DEFAULT_PARAMS).filter((key) => key !== 'landingZoneMultiplier');
  assert.deepEqual(keys.sort(), expected.sort(), 'Inputs rows vs DEFAULT_PARAMS');
});

test('spec safety bands match SAFETY_BANDS', () => {
  const rows = tableRows('Safety bands');
  for (const [key, { label, unit, caution, danger }] of Object.entries(SAFETY_BANDS)) {
    const row = rows.find(([metric]) => metric === label);
    const message = `Safety bands: ${label} vs SAFETY_BANDS.${key}`;
    assert.ok(row, message);
    const [, safe, range, unsafe] = row;
    assert.equal(safe, `< ${caution} ${unit}`, `${message}.caution`);
    assert.equal(unsafe, `≥ ${danger} ${unit}`, `${message}.danger`);
    assert.equal(range, `${caution}–${danger} ${unit}`, `${message}.caution and .danger`);
  }
  assert.equal(rows.length, Object.keys(SAFETY_BANDS).length, 'Safety bands rows vs SAFETY_BANDS');
});

test('spec heuristics and landing-zone range match constants', () => {
  const efficiency = spec.match(/usable energy with ([\d.]+)% efficiency/);
  const mass = spec.match(/arm mass ≈ ([\d.]+) kg per metre/);
  assert.equal(Number(efficiency?.[1]) / 100, EFFICIENCY, 'Model: efficiency vs EFFICIENCY');
  assert.equal(Number(mass?.[1]), ARM_MASS_PER_METRE, 'Model: arm mass vs ARM_MASS_PER_METRE');

  const note = spec.split(/\r?\n/).find((line) => line.includes('landing-zone multiplier'));
  const initial = note?.match(/default ([\d.]+)x/);
  const range = note?.match(/slider ([\d.]+)[–-](\d+(?:\.\d+)?)\b/);
  const slider = PARAM_SPECS.find(({ key }) => key === 'landingZoneMultiplier');
  const message = 'Inputs: landing-zone multiplier vs PARAM_SPECS.landingZoneMultiplier';
  assert.ok(slider, message);
  assert.equal(Number(initial?.[1]), DEFAULT_PARAMS.landingZoneMultiplier,
    'Inputs: landing-zone multiplier vs DEFAULT_PARAMS.landingZoneMultiplier');
  assert.equal(Number(range?.[1]), slider.min, `${message}.min`);
  assert.equal(Number(range?.[2]), slider.max, `${message}.max`);
});
