import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, computeLobber } from '../src/toys/trebuchet/physics.js';
import { DEFAULT_PARAMS, EFFICIENCY } from '../src/toys/trebuchet/constants.js';
import { NOTICE, atDefaults, fromQuery, toQuery, bandValueText, baselineText, marginText, summaryLine, clearZoneText, fmt, energyBudget, energyText, landingKnown, detailRows, TEST_IDEAS, PARAM_SPECS, parseDraft, commitDraft, draftNote, isShownDraft, shownValue, typingValue, rangeText, releaseHint, warningText, heuristicsNote, sliderSpec, stepValue, toDisplay, toMetric, round, setupRows, MODES, unitFor } from '../src/toys/trebuchet/ui.js';

test('notice says the important things in plain words, and the page renders it', () => {
  const text = Object.values(NOTICE).join(' ');
  for (const w of ['physics toy', 'rough estimates', 'Never launch a person', 'sandbag', 'real engineering review', '18-inch marble trebuchet'])
    assert.ok(text.includes(w), w);
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.includes('{NOTICE.rules}') && page.includes('{NOTICE.origin}'));
  assert.ok(page.indexOf('Safety notice') < page.indexOf('data-testid="summary"'), 'notice comes before the summary');
});

test('heuristicsNote formats efficiency and arm mass per unit system', () => {
  assert.equal(heuristicsNote('metric'), 'Efficiency (70%) and arm mass (15 kg/m) are rough heuristics, not measurements.');
  assert.equal(heuristicsNote('imperial'), 'Efficiency (70%) and arm mass (10.1 lb/ft) are rough heuristics, not measurements.');
});

test('number inputs accept decimals (step any)', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const numberInputs = page.match(/<input\b[^>]*\stype="number"[^>]*>/g) ?? [];
  assert.ok(numberInputs.length > 0, 'Expected at least one number input');
  for (const input of numberInputs) assert.match(input, /\sstep="any"/);
});

test('share link falls back to a prompt and announces status', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const catchBlock = page.slice(page.indexOf('const share'), page.indexOf('return (', page.indexOf('const share')));
  assert.match(catchBlock, /catch\s*\{[^}]*window\.prompt\([^)]*window\.location\.href/);
  assert.match(page, /role="status"[^>]*>\{copied \? 'Link copied\.' : ''\}/);
  assert.match(page, /clearTimeout\(timer\.current\)/);
});

test('URL state round-trips and survives garbage', () => {
  const params = { ...DEFAULT_PARAMS, counterWeight: 300, enableRelease: true, releaseAngle: 20 };
  const back = fromQuery(toQuery(params, 'imperial'));
  assert.deepEqual(back.params, params);
  assert.equal(back.system, 'imperial');
  assert.deepEqual(fromQuery('').params, DEFAULT_PARAMS);
  assert.deepEqual(fromQuery('?armLength=abc&counterWeight=&fulcrumHeight=9999').params.armLength, DEFAULT_PARAMS.armLength);
  assert.equal(fromQuery('?fulcrumHeight=9999').params.fulcrumHeight, 15);
});

test('share link restores every imperial slider position exactly', () => {
  const system = 'imperial';
  function check(key, value) {
    const params = { ...DEFAULT_PARAMS, [key]: value };
    const back = fromQuery(toQuery(params, system));
    assert.deepEqual(back.params, params);
    assert.equal(back.system, system);
    const before = computeLobber(params);
    const after = computeLobber(back.params);
    assert.equal(summaryLine(after, back.system), summaryLine(before, system));
    assert.equal(clearZoneText(after, back.system), clearZoneText(before, system));
    assert.deepEqual(setupRows(back.params, back.system), setupRows(params, system));
  }

  for (const spec of PARAM_SPECS) {
    if (spec.kind !== 'length' && spec.kind !== 'mass') continue;
    const { min, max, step } = sliderSpec(spec, system);
    for (let v = min; v <= max; v += step) check(spec.key, toMetric(v, spec.kind, system));
  }
  for (const [key, text] of [['armLength', '16.4'], ['counterWeight', '1000'], ['projectileWeight', '110']]) {
    const spec = PARAM_SPECS.find((s) => s.key === key);
    check(key, parseDraft(text, spec, system).value);
  }
});

test('legacy share links retain their metric values and units', () => {
  for (const [query, changes, system] of [
    ['armLength=5.029&u=imp', { armLength: 5.029 }, 'imperial'],
    ['counterWeight=453.592', { counterWeight: 453.592 }, 'metric'],
    ['projectileWeight=49.895&enableRelease=1&releaseAngle=20&u=imp',
      { projectileWeight: 49.895, enableRelease: true, releaseAngle: 20 }, 'imperial'],
  ]) {
    assert.deepEqual(fromQuery(query), { params: { ...DEFAULT_PARAMS, ...changes }, system });
  }
});

test('toQuery and the URL sync ignore any pinned baseline', () => {
  const params = { ...DEFAULT_PARAMS, counterWeight: 800 };
  const q = toQuery(params, 'imperial');
  // Comparing against a baseline reads params but never writes them or the query.
  for (const metric of Object.keys(computeLobber(params).bands))
    baselineText(metric, computeLobber(params).bands[metric], computeLobber(DEFAULT_PARAMS).bands[metric], 'imperial');
  assert.equal(toQuery(params, 'imperial'), q);
  assert.equal(q, 'counterWeight=800&u=imp');
  assert.equal(toQuery.length, 2, 'toQuery takes only params and units');
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.match(page, /const q = toQuery\(params, system\);/);
  assert.match(page, /\}, \[params, system\]\);/);
  assert.doesNotMatch(page, /localStorage|sessionStorage/, 'the baseline is not persisted');
  assert.match(page, /<button type="button" ref=\{resetRef\} onClick=\{reset\}[^>]*>Reset<\/button>/);
  const handler = sourceBlock(page, 'const reset = () => {');
  assert.match(handler, /const fresh = \{ \.\.\.DEFAULT_PARAMS \};/);
  assert.match(handler, /setState\(\(s\) => \(\{ \.\.\.s, params: fresh \}\)\);/, 'Reset changes params only, keeping the baseline');
  assert.doesNotMatch(handler, /baseline|system/i, 'Reset never touches the baseline or units');
});

// Body of a top-level `const name = () => {` handler in Lobber.jsx, up to its closing `  };`.
function sourceBlock(page, start) {
  const from = page.indexOf(start);
  assert.ok(from > 0, `${start} found`);
  return page.slice(from, page.indexOf('\n  };', from));
}

test('Reset offers Undo reset that restores the exact previous params', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  // Already-default params: Reset does nothing, so it never offers an undo.
  assert.equal(atDefaults(DEFAULT_PARAMS), true);
  assert.equal(atDefaults({ ...DEFAULT_PARAMS }), true);
  assert.equal(atDefaults(fromQuery('?u=imp').params), true);
  for (const query of ['?counterWeight=800', '?enableRelease=1', '?armLength=4.37', '?counterWeight=500.0000001'])
    assert.equal(atDefaults(fromQuery(query).params), false, query);
  const handler = sourceBlock(page, 'const reset = () => {');
  assert.match(handler, /^const reset = \(\) => \{\n    if \(atDefaults\(params\)\) return;/, 'the default guard runs before anything is set');
  assert.match(handler, /setUndo\(\{ prev: params, reset: fresh \}\);/);
  // Undo puts back the very params object Reset replaced, so the query is bit-for-bit what it was.
  const undo = sourceBlock(page, 'const undoReset = () => {');
  assert.match(undo, /setState\(\(s\) => \(\{ \.\.\.s, params: undo\.prev \}\)\);/);
  assert.match(undo, /setUndo\(null\);/);
  assert.doesNotMatch(undo, /baseline|system/i, 'Undo keeps the units and the baseline');
  for (const query of ['counterWeight=800&u=imp', 'armLength=4.37&counterWeight=500.0000001&enableRelease=1', 'projectileWeight=31.751465&u=imp']) {
    const { params, system } = fromQuery(`?${query}`);
    assert.equal(toQuery({ ...DEFAULT_PARAMS }, system), system === 'imperial' ? 'u=imp' : '');
    assert.equal(toQuery(params, system), query, 'the kept object round-trips to the same query');
  }
  // Shown only while Reset's own params object is on screen: any other params change drops it.
  assert.match(page, /const canUndo = undo !== null && undo\.reset === params;/);
  assert.match(page, /\{canUndo && <button type="button" onClick=\{undoReset\}[^>]*>Undo reset<\/button>\}/);
  assert.match(page, /<span className="sr-only" role="status" aria-atomic="true">\{canUndo \? 'Settings reset\. Undo reset is available\.' : ''\}<\/span>/);
  // Last in the settings row, so a double click on Undo can't land on Pin/Clear baseline as the row closes up.
  assert.ok(page.indexOf('>Reset</button>') < page.indexOf("'Pin as baseline'") && page.indexOf('>Print</button>') < page.indexOf('>Undo reset</button>'), 'Undo reset comes after Print');
  assert.match(page, />Print<\/button>\n\s*\{\/\*[^*]*\*\/\}\n\s*\{canUndo && /, 'nothing but a comment between Print and Undo reset');
  assert.match(page, />Undo reset<\/button>\}\n\s*<span className="sr-only" role="status"[^\n]*\n\s*<\/div>/, 'only the status message follows Undo reset in the row');
  // Units keep params, and only Reset and Undo write whole params objects.
  assert.match(page, /setState\(\(s\) => \(\{ \.\.\.s, system: u \}\)\)/);
  assert.equal(page.match(/params: [\w.]+ \}/g).length, 2);
  // Never in the URL, storage, the print sheet or the compact bar.
  assert.doesNotMatch(page, /localStorage|sessionStorage|pushState/);
  const between = (start, end) => {
    const from = page.indexOf(start);
    const to = end ? page.indexOf(end, from) : page.length;
    assert.ok(from > 0 && to > from, `${start} found`);
    return page.slice(from, to);
  };
  assert.doesNotMatch(between('const q = toQuery(params, system);', '}, [params, system]);'), /undo/i);
  assert.doesNotMatch(between('function PrintSheet', 'function Field'), /undo/i);
  assert.doesNotMatch(between('{showBar && ('), /undo/i);
});

const pinnedBands = () => [computeLobber(DEFAULT_PARAMS).bands, computeLobber({ ...DEFAULT_PARAMS, counterWeight: 800 }).bands];

test('baselineText shows signed change in metric and imperial', () => {
  const [base, heavy] = pinnedBands();
  for (const [metric, system, up, down] of [
    ['peakG', 'metric', 'pinned 2.0 g, +0.5 g', 'pinned 2.5 g, -0.5 g'],
    ['maxHeight', 'metric', 'pinned 5.0 m, +2.1 m', 'pinned 7.1 m, -2.1 m'],
    ['impactSpeed', 'metric', 'pinned 9.9 m/s, +1.9 m/s', 'pinned 11.8 m/s, -1.9 m/s'],
    ['peakG', 'imperial', 'pinned 2.0 g, +0.5 g', 'pinned 2.5 g, -0.5 g'],
    ['maxHeight', 'imperial', 'pinned 16.4 ft, +6.9 ft', 'pinned 23.3 ft, -6.9 ft'],
    ['impactSpeed', 'imperial', 'pinned 32.5 ft/s, +6.2 ft/s', 'pinned 38.7 ft/s, -6.2 ft/s'],
  ]) {
    assert.equal(baselineText(metric, heavy[metric], base[metric], system), up, `${metric} ${system}`);
    assert.equal(baselineText(metric, base[metric], heavy[metric], system), down, `${metric} ${system}`);
    assert.ok(up.startsWith(`pinned ${bandValueText(metric, base[metric], system)}, `), 'pinned value uses the readout text');
  }
  // The change is between the printed readouts, at the finer precision, so pinned + change = shown.
  for (const [metric, now, pinned, system, expected] of [
    ['maxHeight', 4.972, 4.2, 'metric', 'pinned 4.2 m, +0.77 m'],
    ['maxHeight', 5.04, 4.96, 'metric', 'pinned 4.96 m, +0.04 m'],
    ['peakG', 2.96, 2.94, 'metric', 'pinned 2.9 g, +0.06 g'],
    ['peakG', 3.0001, 2.9999, 'metric', 'pinned 2.999 g, +0.001 g'],
    ['peakG', 2.9999, 3.0001, 'metric', 'pinned 3.0 g, -0.001 g'],
    ['maxHeight', 4.998, 6, 'imperial', 'pinned 19.7 ft, -3.302 ft'],
  ]) {
    const text = baselineText(metric, classify(metric, now), classify(metric, pinned), system);
    assert.equal(text, expected, `${metric} ${now} vs ${pinned}`);
    const [, base, sign, change] = text.match(/^pinned ([\d.]+) \S+, ([+-])([\d.]+) /);
    const shown = Number(bandValueText(metric, classify(metric, now), system).split(' ')[0]);
    assert.equal(round(Number(base) + (sign === '+' ? 1 : -1) * Number(change), 3), shown, text);
  }
});

test('baselineText says same as pinned for identical bands', () => {
  const [base, heavy] = pinnedBands();
  for (const system of ['metric', 'imperial'])
    for (const metric of Object.keys(base)) {
      assert.equal(baselineText(metric, base[metric], base[metric], system), 'same as pinned');
      assert.equal(baselineText(metric, heavy[metric], heavy[metric], system), 'same as pinned');
    }
  // Float noise and changes too small to move the printed readout are the same, never '+0.000' or '-0.0'.
  assert.equal(baselineText('peakG', classify('peakG', 2 + 1e-12), classify('peakG', 2), 'metric'), 'same as pinned');
  assert.equal(baselineText('peakG', classify('peakG', 2 - 1e-12), classify('peakG', 2), 'metric'), 'same as pinned');
  assert.equal(baselineText('peakG', classify('peakG', 2.01), classify('peakG', 2), 'metric'), 'same as pinned');
  // A change hidden by rounding in one unit system can show in the other.
  assert.equal(baselineText('maxHeight', classify('maxHeight', 2.04), classify('maxHeight', 2), 'metric'), 'same as pinned');
  assert.equal(baselineText('maxHeight', classify('maxHeight', 2.04), classify('maxHeight', 2), 'imperial'), 'pinned 6.6 ft, +0.1 ft');
});

test('baselineText handles N/A current or pinned values', () => {
  const [base] = pinnedBands();
  const under = computeLobber(fromQuery('?fulcrumHeight=1&armLength=12&slingLength=6').params).bands;
  for (const metric of ['maxHeight', 'impactSpeed']) assert.equal(under[metric].value, null, metric);
  assert.equal(baselineText('maxHeight', under.maxHeight, base.maxHeight, 'metric'), 'pinned 5.0 m, now N/A');
  assert.equal(baselineText('impactSpeed', under.impactSpeed, base.impactSpeed, 'imperial'), 'pinned 32.5 ft/s, now N/A');
  for (const system of ['metric', 'imperial'])
    for (const metric of ['maxHeight', 'impactSpeed']) {
      assert.equal(baselineText(metric, base[metric], under[metric], system), 'pinned N/A');
      assert.equal(baselineText(metric, under[metric], under[metric], system), 'pinned N/A');
    }
  for (const text of Object.keys(base).flatMap((m) => [baselineText(m, under[m], base[m], 'metric'), baselineText(m, base[m], under[m], 'imperial')]))
    assert.doesNotMatch(text, /NaN|undefined|null/);
});

test('Lobber pins a baseline in component state with a toggle beside Reset', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.match(page, /\{baseline \? 'Clear baseline' : 'Pin as baseline'\}/);
  assert.ok(page.indexOf('>Reset</button>') < page.indexOf("'Pin as baseline'"), 'the pin button sits in the settings row after Reset');
  assert.match(page, /baselineText\(metric, band, base\.bands\[metric\], system\)/);
  assert.match(page, /Pinned: \{summaryLine\(base, system\)\}/);
  // The announcement and the compact bar never carry baseline text.
  const barStart = page.indexOf('{showBar && (');
  assert.ok(barStart > 0, 'compact bar found');
  const bar = page.slice(barStart, page.indexOf(')}', barStart));
  assert.ok(bar.includes('{summary}'));
  assert.doesNotMatch(bar, /base/i);
  assert.match(page, /setAnnouncement\(`\$\{summary\}\. Overall \$\{overallText\}\.`\)/);
});

test('margins say how far over/under the band edge', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  const txt = marginText('peakG', { value: 4, level: 'caution', caution: 3, danger: 5 }, 'metric');
  assert.match(txt, /1.0 g over the caution edge/);
  assert.match(txt, /1.0 g under danger/);
  assert.match(marginText('impactSpeed', { value: 15, level: 'danger', caution: 9, danger: 13 }, 'metric'), /2.0 m\/s over the danger edge/);
  assert.match(marginText('maxHeight', r.bands.maxHeight, 'imperial'), /ft/);
});

test('band value text never reads at an edge the band has not reached', () => {
  for (const [metric, value, system, expected] of [
    ['maxHeight', 4.972, 'metric', '4.97 m'],
    ['maxHeight', 4.998, 'imperial', '16.398 ft'],
    ['peakG', 2.96, 'metric', '2.96 g'],
    ['impactSpeed', 8.96, 'metric', '8.96 m/s'],
    ['maxHeight', 4.24, 'metric', '4.2 m'],
    ['maxHeight', 4.9999, 'metric', '4.999 m'],
    ['maxHeight', 9.9999, 'imperial', '32.799 ft'],
    ['maxHeight', 5, 'metric', '5.0 m'],
    ['peakG', null, 'metric', 'N/A'],
  ]) {
    assert.equal(bandValueText(metric, classify(metric, value), system), expected);
  }
});

test('summary line has landing, spread, speed and g; imperial converts', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  assert.match(summaryLine(r, 'metric'), /^Lands at [\d.]+ m ± [\d.]+ m at [\d.]+ m\/s, peak [\d.]+ g$/);
  assert.match(summaryLine(r, 'imperial'), /ft ± .* ft at .* ft\/s/);
  assert.equal(fmt(1, 'length', 'imperial'), '3.3 ft');
  assert.equal(fmt(NaN, 'length', 'metric'), 'N/A');
});

test('summary line uses the band precision for speed and peak g', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  r.impactSpeed = 8.96;
  r.peakGFelt = 2.96;
  r.bands.impactSpeed = classify('impactSpeed', r.impactSpeed);
  r.bands.peakG = classify('peakG', r.peakGFelt);
  assert.match(summaryLine(r, 'metric'), / at 8\.96 m\/s, peak 2\.96 g$/);
});

test('warningText formats rider-underground and swing-ground-collision in ft for imperial', () => {
  const { warnings, geometry } = computeLobber({ ...DEFAULT_PARAMS, fulcrumHeight: 3 });
  for (const [code, height] of [
    ['rider-underground', geometry.riderStartHeight],
    ['swing-ground-collision', geometry.swingBottomHeight],
  ]) {
    const warning = warnings.find((w) => w.code === code);
    assert.ok(warning, code);
    assert.equal(warning.values.height, height);
    const imperial = warningText(warning, 'imperial');
    assert.match(imperial, /ft/);
    assert.doesNotMatch(imperial, / m\b/);
    assert.ok(imperial.includes(fmt(height, 'length', 'imperial')));
    assert.match(warningText(warning, 'metric'), / m\b/);
  }
});

test('warningText formats both swing-past-horizontal lengths in the selected units', () => {
  const { warnings } = computeLobber({ counterWeight: 2000 });
  const warning = warnings.find((w) => w.code === 'swing-past-horizontal');
  assert.ok(warning);
  const imperial = warningText(warning, 'imperial');
  assert.match(imperial, /ft/);
  assert.doesNotMatch(imperial, / m\b/);
  for (const length of [warning.values.heightGain, warning.values.radius]) {
    assert.ok(imperial.includes(fmt(length, 'length', 'imperial')));
    assert.ok(warningText(warning, 'metric').includes(fmt(length, 'length', 'metric')));
  }
});

test('warningText formats release-underground height and counterweight clearance in the selected units', () => {
  const { warnings } = computeLobber({ fulcrumHeight: 1, enableRelease: true, releaseAngle: 0 });
  for (const [code, length] of [
    ['release-underground', ({ height }) => height],
    ['counterweight-ground-collision', ({ clearance }) => -clearance],
  ]) {
    const warning = warnings.find((w) => w.code === code);
    assert.ok(warning, code);
    const value = length(warning.values);
    const imperial = warningText(warning, 'imperial');
    assert.ok(imperial.includes(fmt(value, 'length', 'imperial')), code);
    assert.doesNotMatch(imperial, / m\b/, code);
    const metric = warningText(warning, 'metric');
    assert.ok(metric.includes(fmt(value, 'length', 'metric')), code);
    assert.doesNotMatch(`${imperial}\n${metric}`, /undefined|NaN|N\/A/, code);
  }
});

test('warningText covers every warning code', () => {
  const warnings = [
    ...computeLobber({ fulcrumHeight: 1, enableRelease: true, releaseAngle: 0 }).warnings,
    ...computeLobber({ counterWeight: 20, enableRelease: true, releaseAngle: 90 }).warnings,
    ...computeLobber({ counterWeight: 2000 }).warnings,
    ...computeLobber({ startAngle: 0 }).warnings,
  ];
  assert.deepEqual(warnings.map(({ code }) => code).sort(), [
    'counterweight-ground-collision',
    'no-counterweight-drop',
    'release-beyond-swing',
    'release-underground',
    'rider-underground',
    'swing-ground-collision',
    'swing-past-horizontal',
  ]);
  for (const warning of warnings) {
    const text = warningText(warning, 'imperial');
    assert.match(text, /\S/, warning.code);
    assert.doesNotMatch(text, /undefined|NaN|N\/A/, warning.code);
  }
});

test('Lobber.jsx renders warnings in the selected unit system', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.match(page, /\{warningText\(w, system\)\}/);
});

test('marginText says "right at" when the safe margin is float noise', () => {
  const t = marginText('maxHeight', { value: 5 - 1e-9, level: 'safe', caution: 5, danger: 8 }, 'metric');
  assert.match(t, /^right at the caution edge \(5\.0 m\)$/);
  assert.doesNotMatch(t, /0\.000/);
});

test('marginText says right at the edge for caution/danger values on the edge', () => {
  const edges = { caution: 5, danger: 10 };
  for (const system of ['metric', 'imperial']) {
    const caution = fmt(edges.caution, 'length', system);
    const danger = fmt(edges.danger, 'length', system);
    for (const noise of [-1e-12, 0, 1e-12]) {
      const cautionText = marginText('maxHeight', { ...edges, value: edges.caution + noise, level: 'caution' }, system);
      const dangerText = marginText('maxHeight', { ...edges, value: edges.danger + noise, level: 'danger' }, system);
      assert.equal(cautionText, `right at the caution edge (${caution}), ${caution} under danger (${danger})`);
      assert.equal(dangerText, `right at the danger edge (${danger})`);
      assert.doesNotMatch(`${cautionText} ${dangerText}`, /-?0\.000/);
    }

    const belowDanger = marginText('maxHeight', { ...edges, value: edges.danger - 0.0001, level: 'caution' }, system);
    assert.match(belowDanger, /, right at the danger edge /);
    assert.doesNotMatch(belowDanger, /-?0\.000/);
  }
});

test('energyBudget splits counterweight PE into rider and losses by EFFICIENCY', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  const b = energyBudget(r);
  assert.equal(b.total, r.energy.potential);
  assert.equal(b.segments[0].key, 'rider');
  assert.equal(b.segments[0].joules, r.energy.usable);
  assert.equal(b.segments[1].key, 'losses');
  assert.ok(Math.abs(b.segments[0].fraction - r.energy.efficiency) < 1e-9);
  assert.ok(Math.abs(b.segments[0].fraction + b.segments[1].fraction - 1) < 1e-9);
});

test('energyBudget returns null for non-finite energy', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  assert.equal(energyBudget({ ...r, energy: { ...r.energy, potential: null } }), null);
  assert.equal(energyBudget({ ...r, energy: { ...r.energy, usable: NaN } }), null);
  assert.equal(energyBudget({ ...r, energy: { ...r.energy, potential: 0 } }), null);
});

test('no-counterweight-drop warning text names the start angle and suggests raising it', () => {
  const warning = computeLobber({ startAngle: 0 }).warnings.find((w) => w.code === 'no-counterweight-drop');
  const expected = 'At a start angle of 0.0° the counterweight does not fall, so nothing launches. Raise the start angle.';
  assert.equal(warningText(warning, 'metric'), expected);
  assert.equal(warningText(warning, 'imperial'), expected);
});

test('energyText says the counterweight does not drop when potential is 0, N/A when not finite', () => {
  const zero = energyText(null, EFFICIENCY, 0);
  assert.match(zero, /counterweight does not drop at this start angle/);
  assert.doesNotMatch(zero, /N\/A|NaN|undefined/);
  for (const potential of [null, NaN, undefined]) {
    assert.equal(energyText(null, EFFICIENCY, potential), 'Energy budget: N/A for this geometry.');
  }
  const r = computeLobber({ startAngle: 0 });
  assert.equal(r.energy.potential, 0);
  assert.equal(energyText(energyBudget(r), r.energy.efficiency, r.energy.potential), zero);
});

test('a 0° start angle reads N/A in the summary and clear zone', () => {
  const r = computeLobber({ startAngle: 0 });
  assert.equal(landingKnown(r), false);
  for (const system of ['metric', 'imperial']) {
    assert.equal(summaryLine(r, system), 'Lands at N/A: this geometry does not work. See the warnings below.');
    assert.equal(clearZoneText(r, system), 'Clear zone: N/A for this geometry.');
  }
  const one = computeLobber({ startAngle: 1 });
  assert.equal(landingKnown(one), true);
  assert.doesNotMatch(summaryLine(one, 'metric'), /N\/A/);
});

test('Lobber.jsx passes the potential energy to energyText', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.includes('energyText(budget, r.energy.efficiency, r.energy.potential)'));
});

test('Lobber.jsx renders the energy budget', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.includes('energyBudget(r)'));
});

test('testing ideas footnote covers the five spec ideas and stays dummy-only', () => {
  const text = TEST_IDEAS.join(' ');
  assert.equal(TEST_IDEAS.length, 5);
  for (const re of [/dock/i, /tether/i, /phone.*accelerometer/i, /dummy runs/i, /parent-operated trigger/i])
    assert.match(text, re);
  assert.ok(text.includes('sandbag'));
  assert.doesNotMatch(text, /launch (a|your) (person|kid|child|rider)/i);
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.match(page, /<details[^>]*>\s*<summary[^>]*>Testing ideas<\/summary>[\s\S]+TEST_IDEAS\.map[\s\S]+<\/details>/);
  assert.ok(page.indexOf('NOTICE.lead') < page.indexOf('Testing ideas'));
});

test('Kid Lobber announces a debounced summary, not the visible panel', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(!page.includes('aria-live'), 'no aria-live on the visible summary');
  assert.match(page, /<p className="sr-only" role="status" aria-atomic="true"[^>]*>\{announcement\}<\/p>/);
  assert.match(page, /const t = setTimeout\(\(\) => setAnnouncement\(`\$\{summary\}\. Overall \$\{overallText\}\.`\), 500\)/);
  assert.match(page, /return \(\) => clearTimeout\(t\)/);
  assert.match(page, /\{copied \? 'Link copied\.' : ''\}/);
});

const spec = (key) => PARAM_SPECS.find((s) => s.key === key);

test('parseDraft keeps partial input below min uncommitted', () => {
  assert.equal(parseDraft('3', spec('counterWeight'), 'metric').inRange, false);
  assert.equal(parseDraft('30', spec('counterWeight'), 'metric').inRange, true);
  assert.deepEqual(parseDraft('300', spec('counterWeight'), 'metric'), { value: 300, inRange: true });
  assert.equal(parseDraft('3', spec('projectileWeight'), 'metric').inRange, false);
  assert.deepEqual(parseDraft('5000', spec('counterWeight'), 'metric'), { value: 2000, inRange: false });
});

test('parseDraft converts imperial lengths', () => {
  const ok = parseDraft('20', spec('armLength'), 'imperial');
  assert.ok(ok.inRange && Math.abs(ok.value - 6.096) < 1e-3);
  const low = parseDraft('2', spec('armLength'), 'imperial');
  assert.equal(low.inRange, false);
  assert.equal(low.value, 1);
});

test('parseDraft rejects empty/garbage', () => {
  for (const t of ['', '  ', 'abc', '-', '1e', undefined])
    assert.deepEqual(parseDraft(t, spec('counterWeight'), 'metric'), { value: null, inRange: false });
});

test('commitDraft leaves the value alone when the draft is the shown number', () => {
  for (const s of PARAM_SPECS) {
    const imperialStep = sliderSpec(s, 'imperial');
    const values = [
      DEFAULT_PARAMS[s.key],
      toMetric(imperialStep.min + imperialStep.step, s.kind, 'imperial'), // an imperial slider step
      round(s.min + (s.max - s.min) / 3, 3), // a 3-decimal URL value
      s.min,
      s.max,
    ];
    for (const system of ['metric', 'imperial'])
      for (const value of values) {
        const text = String(shownValue(value, s, system));
        assert.equal(commitDraft(text, value, s, system), null, `${s.key} ${system} ${value} shown as ${text}`);
        assert.equal(commitDraft(` ${text} `, value, s, system), null, `${s.key} ${system} padded`);
        assert.equal(isShownDraft(text, value, s, system), true);
      }
  }
});

test('commitDraft covers the drift cases from the issue', () => {
  const arm = spec('armLength');
  assert.equal(shownValue(5, arm, 'imperial'), 16.4);
  assert.equal(commitDraft('16.4', 5, arm, 'imperial'), null);
  assert.equal(commitDraft('16.40', 5, arm, 'imperial'), null);
  const fifteenFt = toMetric(15, 'length', 'imperial');
  assert.equal(commitDraft('4.57', fifteenFt, arm, 'metric'), null);
  assert.equal(commitDraft('15', fifteenFt, arm, 'imperial'), null);
  assert.equal(commitDraft('5', 4.999, arm, 'metric'), null);
  assert.equal(commitDraft('16.4', 4.999, arm, 'imperial'), null);
});

test('commitDraft commits real edits, clamped, and rejects garbage', () => {
  const arm = spec('armLength');
  assert.equal(commitDraft('6', 5, arm, 'metric'), 6);
  assert.equal(commitDraft('4.99', 5, arm, 'metric'), 4.99);
  assert.equal(commitDraft('20', 5, arm, 'imperial'), toMetric(20, 'length', 'imperial'));
  assert.equal(commitDraft('100', 5, arm, 'metric'), 12);
  assert.equal(commitDraft('0', 5, arm, 'imperial'), 1);
  assert.equal(commitDraft('300', 500, spec('counterWeight'), 'metric'), 300);
  for (const t of ['', '  ', 'abc', '-', '1e', undefined]) {
    assert.equal(commitDraft(t, 5, arm, 'metric'), null, String(t));
    assert.equal(isShownDraft(t, 0, spec('startAngle'), 'metric'), false, String(t));
  }
  assert.equal(commitDraft('5', 0, spec('startAngle'), 'metric'), 5);
});

// Replays keystrokes through Field's while-typing path, then the blur commit.
function typeThenBlur(texts, start, s, system) {
  let value = start;
  for (const t of texts) {
    const v = typingValue(t, value, start, s, system);
    if (v !== null) value = v;
  }
  const v = commitDraft(texts.at(-1), value, s, system);
  return v === null ? value : v;
}

test('typingValue: retyping the shown number restores the exact focused value', () => {
  const arm = spec('armLength');
  // '16' commits 4.8768 m on the way; '16.4' must bring back 5 m, not 4.99872 m.
  assert.equal(typeThenBlur(['1', '16', '16.4'], 5, arm, 'imperial'), 5);
  assert.equal(typeThenBlur(['16.', '16', '16.', '16.4'], 5, arm, 'imperial'), 5);
  assert.equal(typeThenBlur(['4', '4.', '4.9', '4.99', '4.999'], 4.999, arm, 'metric'), 4.999);
  assert.equal(typeThenBlur(['5'], 4.999, arm, 'metric'), 4.999);
  for (const s of PARAM_SPECS)
    for (const system of ['metric', 'imperial']) {
      const start = toMetric(sliderSpec(s, 'imperial').min + sliderSpec(s, 'imperial').step, s.kind, 'imperial');
      const text = String(shownValue(start, s, system));
      const keys = [...text].map((_, i) => text.slice(0, i + 1));
      assert.equal(typeThenBlur(keys, start, s, system), start, `${s.key} ${system} retyped ${text}`);
    }
});

test('typingValue commits real in-range edits and waits on partial or garbage input', () => {
  const arm = spec('armLength');
  const cw = spec('counterWeight');
  assert.equal(typingValue('6', 5, 5, arm, 'metric'), 6);
  assert.equal(typingValue('3', 500, 500, cw, 'metric'), null); // below min: wait
  assert.equal(typingValue('30', 500, 500, cw, 'metric'), 30);
  assert.equal(typingValue('5000', 500, 500, cw, 'metric'), null); // clamping waits for blur/Enter
  assert.equal(typingValue('abc', 5, 5, arm, 'metric'), null);
  assert.equal(typingValue('5', 5, 5, arm, 'metric'), null);
  assert.equal(typeThenBlur(['3', '30', '300'], 500, cw, 'metric'), 300);
  assert.equal(typeThenBlur(['2', '20'], 5, arm, 'imperial'), toMetric(20, 'length', 'imperial'));
  assert.equal(typeThenBlur(['1', '10', '100'], 5, arm, 'metric'), 12);
});

test('Field commits through commitDraft and typingValue', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const field = page.slice(page.indexOf('function Field'), page.indexOf('function EnergyBar'));
  assert.match(field, /commitDraft\(draft, value, spec, system\)/);
  assert.match(field, /typingValue\(e\.target\.value, value, base\.current, spec, system\)/);
  assert.match(field, /onFocus=\{\(\) => \{ editing\.current = true; base\.current = value; \}\}/);
  assert.match(field, /onBlur=\{\(\) => \{ editing\.current = false; commit\(\); \}\}/);
  assert.match(field, /if \(e\.key === 'Enter'\) commit\(\)/);
});

test('stepValue steps on the slider grid in metric and imperial', () => {
  const spec = (key) => PARAM_SPECS.find((s) => s.key === key);
  const ratio = spec('armRatio');
  assert.equal(stepValue(4, ratio, 'metric', 1), 4.1);
  assert.equal(stepValue(4, ratio, 'metric', -1), 3.9);
  assert.equal(stepValue(4.1, ratio, 'metric', 1), 4.2);
  assert.equal(stepValue(4.25, ratio, 'metric', 1), 4.3);
  assert.equal(stepValue(4.25, ratio, 'metric', -1), 4.2);
  assert.equal(stepValue(4, ratio, 'imperial', 1), 4.1, 'ratios do not convert');
  const cw = spec('counterWeight');
  assert.equal(stepValue(500, cw, 'metric', 1), 510);
  assert.equal(stepValue(500, cw, 'metric', -1), 490);
  assert.equal(shownValue(2000, cw, 'imperial'), 4409.24);
  assert.equal(stepValue(2000, cw, 'imperial', 1), 2000);
  assert.equal(stepValue(2000, cw, 'imperial', -1), toMetric(4400, 'mass', 'imperial'));
  assert.equal(shownValue(stepValue(2000, cw, 'imperial', -1), cw, 'imperial'), 4400);
  const arm = spec('armLength');
  assert.equal(shownValue(5, arm, 'imperial'), 16.4);
  assert.equal(stepValue(5, arm, 'imperial', 1), toMetric(16.5, 'length', 'imperial'));
  assert.equal(shownValue(stepValue(5, arm, 'imperial', 1), arm, 'imperial'), 16.5);
  assert.equal(shownValue(stepValue(5, arm, 'imperial', -1), arm, 'imperial'), 16);
  const zone = spec('landingZoneMultiplier');
  assert.equal(stepValue(1.5, zone, 'metric', 1), 1.6);
  assert.equal(stepValue(2, zone, 'metric', 1), 2);
  // Walking the whole metric range one key at a time lands on exact grid values.
  let v = ratio.min;
  for (let i = 0; i < 100 && v < ratio.max; i++) {
    const next = stepValue(v, ratio, 'metric', 1);
    assert.equal(next, round(v + ratio.step, 6), `armRatio ${v} up`);
    v = next;
  }
  assert.equal(v, ratio.max);
});

test('stepValue never leaves the spec range', () => {
  for (const spec of PARAM_SPECS) {
    for (const system of ['metric', 'imperial']) {
      for (const start of [spec.min, spec.max, DEFAULT_PARAMS[spec.key]]) {
        for (const direction of [1, -1]) {
          const label = `${spec.key} ${system} ${start} ${direction}`;
          const v = stepValue(start, spec, system, direction);
          assert.ok(v >= spec.min && v <= spec.max, label);
          const atLimit = direction > 0 ? start === spec.max : start === spec.min;
          if (atLimit) assert.equal(v, start, `${label} stays at the limit`);
          else assert.ok(direction > 0 ? v > start : v < start, `${label} moves`);
        }
      }
      // Every slider position steps to its neighbour, matching the slider beside the field.
      const { min, max, step } = sliderSpec(spec, system);
      const n = Math.round((max - min) / step);
      for (let i = 0; i <= n; i++) {
        const pos = round(min + i * step, 6);
        const value = Math.min(spec.max, Math.max(spec.min, toMetric(pos, spec.kind, system)));
        const up = stepValue(value, spec, system, 1);
        const down = stepValue(value, spec, system, -1);
        assert.ok(up >= spec.min && up <= spec.max && down >= spec.min && down <= spec.max, `${spec.key} ${system} ${pos}`);
        if (i < n) assert.equal(shownValue(up, spec, system), round(pos + step, 2), `${spec.key} ${system} ${pos} up`);
        if (i > 0) assert.equal(shownValue(down, spec, system), round(pos - step, 2), `${spec.key} ${system} ${pos} down`);
      }
    }
  }
});

test('Field handles ArrowUp/ArrowDown through stepValue with preventDefault', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const field = page.slice(page.indexOf('function Field'), page.indexOf('function EnergyBar'));
  const keys = field.slice(field.indexOf('onKeyDown='), field.indexOf('onBlur='));
  assert.match(keys, /e\.key === 'ArrowUp' \|\| e\.key === 'ArrowDown'/);
  assert.match(keys, /e\.preventDefault\(\)/);
  assert.match(keys, /nudge\(e\.key === 'ArrowUp' \? 1 : -1\)/);
  assert.match(field, /const v = stepValue\(value, spec, system, direction\);/);
  assert.match(field, /if \(v !== value\) onChange\(v\);\s*setDraft\(String\(shownValue\(v, spec, system\)\)\);/);
});

test('rangeText shows the allowed range in current units, typeable at both ends', () => {
  assert.equal(rangeText(spec('counterWeight'), 'metric'), '10\u20132000 kg');
  assert.match(rangeText(spec('counterWeight'), 'imperial'), /^22(\.1)?\u20134409(\.\d)? lb$/);
  for (const s of PARAM_SPECS) for (const sys of ['metric', 'imperial']) {
    const [lo, hi] = rangeText(s, sys).split(/\u2013|\s/).map(Number);
    assert.ok(parseDraft(String(lo), s, sys).inRange && parseDraft(String(hi), s, sys).inRange, s.key + sys);
  }
});

test('draftNote flags out-of-range drafts with the value leaving the field commits (metric)', () => {
  const arm = spec('armLength');
  assert.equal(draftNote('20', 5, arm, 'metric'), 'Above the maximum: leaving the field uses 12 m');
  assert.equal(draftNote('0.5', 5, arm, 'metric'), 'Below the minimum: leaving the field uses 1 m');
  assert.equal(draftNote('-3', 5, arm, 'metric'), 'Below the minimum: leaving the field uses 1 m');
  assert.equal(draftNote('12', 5, arm, 'metric'), '');
  assert.equal(draftNote('7.5', 5, arm, 'metric'), '');
  assert.equal(draftNote('', 5, arm, 'metric'), '');
  assert.equal(draftNote('  ', 5, arm, 'metric'), '');
  assert.equal(draftNote('5', 5, arm, 'metric'), '');
  assert.equal(draftNote('90', 45, spec('startAngle'), 'metric'), 'Above the maximum: leaving the field uses 80°');
  assert.equal(draftNote('9', 3, spec('armRatio'), 'metric'), 'Above the maximum: leaving the field uses 8');
  assert.equal(draftNote('3', 1, spec('landingZoneMultiplier'), 'metric'), 'Above the maximum: leaving the field uses 2×');
});

test('draftNote flags out-of-range drafts with the value leaving the field commits (imperial)', () => {
  const arm = spec('armLength');
  const cw = spec('counterWeight');
  assert.equal(draftNote('50', 5, arm, 'imperial'), `Above the maximum: leaving the field uses ${shownValue(12, arm, 'imperial')} ft`);
  assert.equal(draftNote('50', 5, arm, 'imperial'), 'Above the maximum: leaving the field uses 39.37 ft');
  assert.equal(draftNote('2', 5, arm, 'imperial'), `Below the minimum: leaving the field uses ${shownValue(1, arm, 'imperial')} ft`);
  assert.equal(draftNote('5000', 500, cw, 'imperial'), `Above the maximum: leaving the field uses ${shownValue(2000, cw, 'imperial')} lb`);
  assert.equal(draftNote('20', 5, arm, 'imperial'), '');
  assert.equal(draftNote('', 5, arm, 'imperial'), '');
  // The shown number never gets a note, even when its rounding lands just outside the range (1 m shows as 3.28 ft).
  assert.equal(parseDraft('3.28', arm, 'imperial').inRange, false);
  assert.equal(draftNote('3.28', 1, arm, 'imperial'), '');
  assert.equal(draftNote(String(shownValue(5, arm, 'imperial')), 5, arm, 'imperial'), '');
});

test('draftNote names exactly what commitDraft commits, and is empty whenever typingValue commits', () => {
  for (const s of PARAM_SPECS) for (const sys of ['metric', 'imperial']) {
    const value = (s.min + s.max) / 2;
    for (const draft of ['', 'abc', '-1000', '0', String(s.min), String(s.max), '1e6', String(shownValue(value, s, sys))]) {
      const note = draftNote(draft, value, s, sys);
      if (typingValue(draft, value, value, s, sys) !== null) assert.equal(note, '', `${s.key} ${sys} ${draft}`);
      if (!note) continue;
      const committed = commitDraft(draft, value, s, sys);
      assert.ok(committed === s.min || committed === s.max, `${s.key} ${sys} ${draft}`);
      const [u] = unitFor(s.kind, sys);
      const uses = `${shownValue(committed, s, sys)}${u ? ' ' + u : ''}`.replace(/ ([°×])$/, '$1');
      const side = committed === s.max ? 'Above the maximum' : 'Below the minimum';
      assert.equal(note, `${side}: leaving the field uses ${uses}`, `${s.key} ${sys} ${draft}`);
    }
  }
});

test('Field flags an out-of-range draft with aria-invalid and a described note, no live region', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const field = page.slice(page.indexOf('function Field'), page.indexOf('function EnergyBar'));
  assert.match(field, /const note = draftNote\(draft, value, spec, system\)/);
  assert.match(field, /\[hintId, extraHint && extraId, note && noteId\]\.filter\(Boolean\)\.join\(' '\)/);
  assert.match(field, /aria-describedby=\{describedBy\} aria-invalid=\{note \? 'true' : undefined\}/);
  assert.match(field, /\{note && <p id=\{noteId\}[^>]*>\{note\}<\/p>\}/);
  assert.doesNotMatch(field, /role="status"|aria-live/);
});

test('Field never resyncs the draft while focused and describes its range', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.includes('editing.current') && page.includes('hintId')&& page.includes('aria-describedby='));
});

const ballisticParams = { ...DEFAULT_PARAMS, enableRelease: true, counterWeight: 1000, releaseAngle: 30 };

test('detailRows lists geometry in metric and imperial', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  const metric = detailRows(r, 'metric');
  const labels = metric.map((x) => x.label);
  for (const l of ['Long arm', 'Short arm', 'Swing radius', 'Counterweight drop', 'Rider start height', 'Swing bottom height', 'Swing rise', 'Max swing angle'])
    assert.ok(labels.some((x) => x.startsWith(l)), l);
  assert.equal(metric.find((x) => x.label === 'Swing rise').text, fmt(r.geometry.swingRise, 'length', 'metric'));
  assert.ok(metric.every((x) => !/\bft\b/.test(x.text)));
  const imperial = detailRows(r, 'imperial');
  assert.equal(imperial.find((x) => x.label === 'Swing rise').text, fmt(r.geometry.swingRise, 'length', 'imperial'));
  assert.ok(imperial.find((x) => x.label === 'Long arm').text.endsWith(' ft'));
  assert.ok(imperial.find((x) => x.label === 'Max swing angle').text.endsWith('°'));
  for (const [system, rows, unit] of [['metric', metric, ' kg'], ['imperial', imperial, ' lb']]) {
    const v = new Map(rows.map((x) => [x.label, x.text]));
    assert.equal(v.get('Peak swing speed (bottom)'), fmt(r.energy.maxSpeed, 'speed', system));
    assert.equal(v.get('Centripetal g at bottom'), `${r.peakG.toFixed(1)} g`);
    assert.equal(v.get('Felt g at bottom (centripetal + 1 g)'), bandValueText('peakG', r.bands.peakG, system));
    assert.ok(v.get('Arm mass (heuristic)').endsWith(unit));
    assert.equal(v.get('Arm mass (heuristic)'), fmt(r.geometry.armMass, 'mass', system));
  }
});

test('detailRows adds ballistic rows only when a trajectory exists', () => {
  const ok = computeLobber(ballisticParams);
  assert.ok(ok.ballistic);
  for (const system of ['metric', 'imperial']) {
    const rows = detailRows(ok, system);
    assert.equal(rows.length, 20);
    const values = new Map(rows.map(({ label, text }) => [label, text]));
    assert.equal(values.get('Swing rise'), fmt(ok.geometry.swingRise, 'length', system));
    assert.equal(values.get('Release point (from base)'), fmt(ok.ballistic.releaseX, 'length', system));
    assert.equal(values.get('Release height'), fmt(ok.ballistic.releaseHeight, 'length', system));
    assert.equal(values.get('Horizontal release speed'), fmt(ok.ballistic.vx, 'speed', system));
    assert.equal(values.get('Vertical release speed'), fmt(ok.ballistic.vy, 'speed', system));
    assert.equal(values.get('Release speed'), fmt(ok.ballistic.releaseSpeed, 'speed', system));
    assert.match(values.get('Flight time'), / s$/);
    assert.ok(values.has('Apex height'));
    assert.ok([...values.keys()].indexOf('Arm mass (heuristic)') < [...values.keys()].indexOf('Release point (from base)'));
    assert.equal(values.get('Flight distance (from release)'), fmt(ok.ballistic.range, 'length', system));
  }
  const unreachable = computeLobber({ ...DEFAULT_PARAMS, enableRelease: true, counterWeight: 10, releaseAngle: 90 });
  assert.equal(unreachable.ballistic, null);
  const unreachableRows = detailRows(unreachable, 'metric');
  assert.equal(unreachableRows.length, 12);
  assert.deepEqual(unreachableRows.map((row) => row.label), detailRows(computeLobber(DEFAULT_PARAMS), 'metric').map((row) => row.label));
});

test('detailRows never prints NaN/undefined', () => {
  const garbage = [
    computeLobber({ ...DEFAULT_PARAMS, armLength: NaN, slingLength: Infinity }),
    computeLobber({ ...ballisticParams, startAngle: -1e9, fulcrumHeight: NaN }),
    { geometry: { longArm: null, shortArm: undefined }, ballistic: { releaseSpeed: NaN }, params: { enableRelease: true } },
    {},
    null,
  ];
  for (const r of garbage) for (const sys of ['metric', 'imperial'])
    for (const row of detailRows(r, sys)) assert.ok(!/NaN|undefined|Infinity/.test(row.text), `${row.label}: ${row.text}`);

  const invalid = computeLobber({ ...ballisticParams, armLength: Number.MAX_VALUE });
  assert.equal(invalid.geometry.swingRise, null);
  const { releaseHeight, vx, vy } = invalid.ballistic;
  assert.deepEqual([releaseHeight, vx, vy], [null, null, null]);
  for (const system of ['metric', 'imperial']) {
    const values = new Map(detailRows(invalid, system).map(({ label, text }) => [label, text]));
    for (const label of ['Swing rise', 'Release height', 'Horizontal release speed', 'Vertical release speed']) {
      assert.equal(values.get(label), 'N/A', label);
    }
  }
  const overflowRows = detailRows({ geometry: { swingRise: Number.MAX_VALUE } }, 'imperial');
  assert.equal(overflowRows.find((row) => row.label === 'Swing rise').text, 'N/A');
});

test('model details panel is a closed details below the energy budget', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.indexOf('<EnergyBar') < page.indexOf('Model details'));
  assert.match(page, /<details[^>]*data-testid="model-details"/);
  assert.ok(!/<details[^>]*\sopen\b/.test(page));
  assert.match(page, /release-beyond-swing warning/);
});

test('releaseHint names the reachable release angle', () => {
  assert.ok(releaseHint(computeLobber(DEFAULT_PARAMS)).includes('62.5°'));
  const all = releaseHint(computeLobber({ ...DEFAULT_PARAMS, counterWeight: 2000, startAngle: 80 }));
  assert.match(all, /Every angle is reachable/);
  assert.equal(releaseHint(null), '');
  assert.equal(releaseHint({ geometry: { maxSwingAngle: null } }), '');
});

test('release-beyond-swing warning formats the release angle', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, counterWeight: 250, enableRelease: true, releaseAngle: 45.123456 });
  const w = r.warnings.find((x) => x.code === 'release-beyond-swing');
  const text = warningText(w, 'metric');
  assert.ok(text.includes('45.1°'));
  assert.ok(!text.includes('45.123456'));
});

test('releaseHint never rounds the reachable angle up', () => {
  const params = { ...DEFAULT_PARAMS, counterWeight: 495, enableRelease: true };
  const hint = releaseHint(computeLobber(params));
  assert.ok(hint.includes('62.1°'), hint);
  const r = computeLobber({ ...params, releaseAngle: 62.1 });
  assert.ok(!r.warnings.some((x) => x.code === 'release-beyond-swing'));
  const row = detailRows(computeLobber(params), 'metric').find((x) => (x.label || x[0]) === 'Max swing angle');
  assert.equal(row.text, '62.1°');
});

test('release-beyond-swing warning never prints equal angles', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, counterWeight: 495, enableRelease: true, releaseAngle: 62.2 });
  const w = r.warnings.find((x) => x.code === 'release-beyond-swing');
  assert.ok(w);
  const [, a, b] = warningText(w, 'metric').match(/angle ([\d.]+)° is beyond the maximum swing of ([\d.]+)°/);
  assert.ok(Number(a) > Number(b), `${a} vs ${b}`);
});

test('swing-past-horizontal warning never prints equal lengths', () => {
  const r = computeLobber({ ...DEFAULT_PARAMS, counterWeight: 930 });
  const w = r.warnings.find((x) => x.code === 'swing-past-horizontal');
  assert.ok(w);
  for (const system of ['metric', 'imperial']) {
    const [, a, b] = warningText(w, system).match(/rise of ([\d.]+) \w+ exceeds the swing radius of ([\d.]+)/);
    assert.ok(Number(a) > Number(b), `${system}: ${a} vs ${b}`);
  }
});

test('clearZoneText gives a range for default params and N/A when the apex is under water', () => {
  const r = computeLobber(DEFAULT_PARAMS);
  for (const system of ['metric', 'imperial']) {
    const text = clearZoneText(r, system);
    assert.equal(text, system === 'metric' ? 'Clear zone: 0.7 m to 10.8 m from the base.' : 'Clear zone: 2.5 ft to 35.4 ft from the base.');
    assert.ok(r.landingZone.min < r.landingZone.max);
  }
  assert.match(clearZoneText(r, 'imperial'), / ft to .* ft from the base/);
  const underground = { fulcrumHeight: 1, armLength: 12, slingLength: 6 };
  for (const params of [underground, { ...underground, enableRelease: true, releaseAngle: 0 }, { fulcrumHeight: 6.5, startAngle: 0 }])
    for (const system of ['metric', 'imperial'])
      assert.equal(clearZoneText(computeLobber(params), system), 'Clear zone: N/A for this geometry.');
});

test('sliderSpec keeps imperial slider positions inside the metric range', () => {
  for (const spec of PARAM_SPECS) {
    assert.deepEqual(sliderSpec(spec, 'metric'), { min: spec.min, max: spec.max, step: spec.step }, spec.key);
    for (const system of ['metric', 'imperial']) {
      const { min, max, step } = sliderSpec(spec, system);
      assert.ok(min < max && step > 0, spec.key);
      const n = Math.round((max - min) / step);
      for (let i = 0; i <= n; i++) {
        const pos = round(min + i * step, 6);
        const m = toMetric(pos, spec.kind, system);
        assert.ok(m >= spec.min - 1e-9 && m <= spec.max + 1e-9, `${spec.key} ${system} ${pos}`);
        const clamped = Math.min(spec.max, Math.max(spec.min, m));
        const back = fromQuery(toQuery({ ...DEFAULT_PARAMS, [spec.key]: clamped }, system));
        assert.equal(round(toDisplay(back.params[spec.key], spec.kind, system), 2), round(pos, 2), `${spec.key} ${system} round trip`);
      }
    }
  }
  assert.deepEqual(sliderSpec(PARAM_SPECS.find((s) => s.key === 'counterWeight'), 'imperial'), { min: 30, max: 4400, step: 10 });
});

test('compact summary bar reuses summaryLine and stays silent', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  assert.ok(page.includes('const summary = summaryLine(r, system)'));
  const bar = page.slice(page.indexOf('{showBar && ('));
  assert.ok(bar.includes('aria-hidden="true"') && bar.includes('{summary}') && bar.includes('lg:hidden'));
  assert.ok(page.includes('IntersectionObserver'));
  assert.ok(page.includes('new ResizeObserver(measure)') && page.includes('ro.disconnect()'));
  assert.ok(page.includes("addEventListener('resize', measure)") && page.includes("removeEventListener('resize', measure)"));
  assert.equal(page.match(/role="status"/g).length, 3);
  assert.ok(/role="status"[^>]*data-testid="summary-status"/.test(page) && page.includes('className="sr-only" role="status" aria-atomic="true" data-testid="summary-status"'));
});

test('setupRows lists the mode and every shown field in the selected units', () => {
  const labels = (rows) => rows.map((row) => row.label);
  const pendulum = setupRows(DEFAULT_PARAMS, 'metric');
  assert.deepEqual(labels(pendulum), ['Mode', ...PARAM_SPECS.filter((s) => !s.ballisticOnly).map((s) => s.label)]);
  assert.equal(pendulum[0].text, MODES[0][1]);
  const ballistic = setupRows({ ...DEFAULT_PARAMS, enableRelease: true }, 'imperial');
  assert.deepEqual(labels(ballistic), ['Mode', ...PARAM_SPECS.map((s) => s.label)]);
  assert.equal(ballistic[0].text, 'Ballistic release');
  const text = (rows, key) => rows.find((row) => row.key === key).text;
  for (const [system, length, mass] of [['metric', / m$/, / kg$/], ['imperial', / ft$/, / lb$/]]) {
    const rows = setupRows({ ...DEFAULT_PARAMS, enableRelease: true }, system);
    for (const key of ['armLength', 'slingLength', 'fulcrumHeight']) assert.match(text(rows, key), length, `${system} ${key}`);
    for (const key of ['counterWeight', 'projectileWeight']) assert.match(text(rows, key), mass, `${system} ${key}`);
    assert.match(text(rows, 'releaseAngle'), /°$/);
    assert.doesNotMatch(rows.map((row) => row.text).join(' '), system === 'metric' ? / (ft|lb)\b/ : / (m|kg)\b/);
    // Each value reads as the number its on-screen field shows.
    for (const spec of PARAM_SPECS) {
      assert.equal(Number(text(rows, spec.key).replace(/[^\d.\-]/g, '')), shownValue(DEFAULT_PARAMS[spec.key], spec, system), `${system} ${spec.key}`);
    }
  }
  assert.equal(text(setupRows({ ...DEFAULT_PARAMS, armLength: 4.37 }, 'metric'), 'armLength'), '4.37 m');
});

test('Kid Lobber has a Print button and a print-only sheet', () => {
  const page = readFileSync(new URL('../src/Lobber.jsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.match(page, /<button type="button" onClick=\{\(\) => window\.print\(\)\}[^>]*>Print<\/button>/);
  assert.ok(page.indexOf('Copy share link') < page.indexOf('>Reset<') && page.indexOf('>Reset<') < page.indexOf('>Print<'));
  assert.match(page, /setupRows\(params, system\)/);
  // The hidden attribute (not CSS alone) keeps the sheet out of main's space-y-4 gaps on screen.
  assert.match(page, /<section className="lobber-print" hidden /);
  const print = css.slice(css.indexOf('@media print'));
  assert.match(print, /\.lobber-page > :not\(main\)/, 'skip link, footer and summary bar are dropped');
  assert.match(print, /\.lobber-results > :not\(\.lobber-diagram\)/, 'only the diagram prints from the results column');
  assert.match(print, /\.lobber-print\[hidden\] \{ display: block;/);
  assert.match(print, /\.lobber-diagram \{ break-inside: avoid; \}/);
  // The sandbag test log stays on one page and its blank rows leave room to write by hand.
  assert.match(page, /<TestLog r=\{r\} system=\{system\} \/>\s*<\/section>/);
  assert.match(print, /\.lobber-print-log \{[^}]*break-inside: avoid;/);
  assert.match(print, /\.lobber-print-run th, \.lobber-print-run td \{ height: 2\.5rem; \}/);
});
