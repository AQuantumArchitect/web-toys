import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { pages } from '../src/pages.js';
import { LEVEL_TEXT, PARAM_SPECS, SAFETY_BANDS, bandValueText, clearZoneText, fmt, fromQuery, landingText, marginText, summaryLine } from '../src/toys/trebuchet/ui.js';
import { computeLobber } from '../src/toys/trebuchet/physics.js';

let server;
let Lobber;
let Landing;
let ShapeThenStyle;

before(async () => {
  server = await createServer({
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  ({ default: Lobber } = await server.ssrLoadModule('/src/Lobber.jsx'));
  ({ default: Landing } = await server.ssrLoadModule('/src/Landing.jsx'));
  ({ default: ShapeThenStyle } = await server.ssrLoadModule('/src/layers.jsx'));
});

after(async () => {
  await server?.close();
});

const ballisticQueries = [
  '?enableRelease=1',
  '?enableRelease=1&releaseAngle=90&counterWeight=10',
];
const undergroundQuery = '?fulcrumHeight=1&armLength=12&slingLength=6';

function renderAt(Component, pathname, search, extra = {}) {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = {
    location: { search, pathname },
    history: { replaceState() {} },
    ...extra,
  };
  try {
    return renderToStaticMarkup(createElement(Component));
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      delete globalThis.window;
    }
  }
}

function renderLobber(search) {
  return renderAt(Lobber, '/trebuchet/', search);
}

test('Lobber diagram viewBox is four finite numbers', () => {
  for (const query of ['', undergroundQuery, '?enableRelease=1&counterWeight=2000&startAngle=80']) {
    const m = renderLobber(query).match(/<svg viewBox="([^"]+)"/);
    assert.ok(m, query);
    const nums = m[1].split(/\s+/).map(Number);
    assert.equal(nums.length, 4, query);
    assert.ok(nums.every(Number.isFinite), query);
  }
});

test('Lobber renders every URL state without NaN or undefined', () => {
  for (const query of ['', '?u=imp', ...ballisticQueries, undergroundQuery, '?armLength=abc&counterWeight=']) {
    const markup = renderLobber(query);
    const label = query || 'default URL';
    assert.match(markup, /data-testid="summary"/, label);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|\[object/, label);
  }
  const imperial = renderLobber('?u=imp');
  assert.match(imperial, / ft/);
  assert.match(imperial, /10\.1 lb\/ft/);
  assert.doesNotMatch(imperial, /kg\/m/);
  assert.match(renderLobber(''), /15 kg\/m/);
});

test('Lobber default markup offers Pin as baseline and shows no pinned text', () => {
  for (const query of ['', '?u=imp', undergroundQuery]) {
    const markup = renderLobber(query);
    assert.match(markup, /<button type="button"[^>]*>Pin as baseline<\/button>/, query);
    assert.doesNotMatch(markup, />pinned |same as pinned|Pinned: |Clear baseline|data-testid="baseline/, query);
  }
});

test('Lobber markup on load offers no Undo reset, so a reload forgets it', () => {
  for (const query of ['', '?u=imp', '?counterWeight=800&u=imp', undergroundQuery]) {
    const markup = renderLobber(query);
    assert.match(markup, /<button type="button"[^>]*>Print<\/button><span class="sr-only" role="status" aria-atomic="true"><\/span>/, query);
    assert.doesNotMatch(markup, /Undo reset|Settings reset/, query);
  }
});

test('Lobber default max-height readout shows CAUTION', () => {
  const markup = renderLobber('');
  assert.match(markup, /Max height above water<\/span><span\b[^>]*>5\.0 m[^<]*\bCAUTION<\/span>/);
});

test('Lobber shows N/A for height and impact when the apex is under water', () => {
  const markup = renderLobber(undergroundQuery);
  assert.match(markup, /data-testid="summary">Lands at N\/A: this geometry does not work\. See the warnings below\.<\/p>/);
  assert.match(markup, /Overall: [^<]*DANGER/);
  for (const label of ['Max height above water', 'Impact speed']) {
    const readout = markup.match(new RegExp(
      `${label}</span><span[^>]*>([^<]*)</span></div><p[^>]*>Not computable for this geometry\\.</p>`,
    ));
    assert.ok(readout, label);
    assert.match(readout[1], /^N\/A\b/, label);
    assert.doesNotMatch(readout[1], /SAFE/, label);
  }
  assert.match(markup, /Clear zone: N\/A for this geometry\./);
  assert.doesNotMatch(markup, /Clear zone: [\d.]+ \w+ to /);
  assert.doesNotMatch(markup, /landing zone /);
  assert.doesNotMatch(markup, /lands about/);
});

test('Lobber apex under water in ballistic mode also drops the landing claims', () => {
  const markup = renderLobber(`${undergroundQuery}&enableRelease=1&releaseAngle=0`);
  assert.match(markup, /Lands at N\/A/);
  assert.match(markup, /Clear zone: N\/A for this geometry\./);
  assert.doesNotMatch(markup, /landing zone |lands about/);
});

test('Lobber release below the water line drops the landing claims', () => {
  const markup = renderLobber('?fulcrumHeight=3&counterWeight=2000&enableRelease=1&releaseAngle=45');
  assert.match(markup, /Lands at N\/A/);
  assert.match(markup, /Clear zone: N\/A for this geometry\./);
  assert.doesNotMatch(markup, /landing zone |lands about/);
});

test('Lobber readout below the caution edge does not print the edge', () => {
  const markup = renderLobber('?counterWeight=496');
  assert.match(markup, /Max height above water<\/span><span\b[^>]*>4\.97 m[^<]*\bSAFE<\/span>/);
  assert.doesNotMatch(markup, /5\.0 m[^<]*SAFE/);
});

test('Lobber shows warnings and ballistic fields when expected', () => {
  assert.match(renderLobber(undergroundQuery), /Design warnings/);
  for (const query of ballisticQueries) {
    assert.match(renderLobber(query), /id="f-releaseAngle"/, query);
  }
  assert.doesNotMatch(renderLobber(''), /id="f-releaseAngle"/);
});

test('Landing links every toy in pages.js', () => {
  const markup = renderToStaticMarkup(createElement(Landing));
  const hrefs = Array.from(markup.matchAll(/<a\b[^>]*\shref="([^"]*)"/g), ([, href]) => href);
  for (const { path } of pages) {
    assert.equal(hrefs.filter((href) => href === path).length, 1, path);
  }
});

test('Landing screenshots use the sizes in pages.js', () => {
  const markup = renderToStaticMarkup(createElement(Landing));
  const images = markup.match(/<img\b[^>]*>/g) ?? [];
  for (const { shot, shotWidth, shotHeight } of pages) {
    const image = images.find((tag) => tag.includes(` src="${shot}"`));
    assert.ok(image, shot);
    assert.equal(image.match(/\swidth="([^"]*)"/)?.[1], String(shotWidth), shot);
    assert.equal(image.match(/\sheight="([^"]*)"/)?.[1], String(shotHeight), shot);
  }
});

const passHeading = /<h2\b[^>]*class="pass-heading">Pass \d+ of \d+/;
const shapeQueries = [
  [''],
  ['?seed=113436', /<p class="prompt-word">Teapot<\/p>/],
  ['?seed=113436&draw=0.0.0', /<button\b[^>]*>New card\b/],
  ['?exercise=warmup', /<h2\b[^>]*class="pass-heading">Pass 1 of 1\b/],
  ['?theme=ocean'],
  ['?theme=space'],
  ['?theme=blocky'],
  ['?wildness=wild'],
  ['?theme=constructor&draw=-1'],
];

for (const [query, expected] of shapeQueries) {
  test(`Shape Then Style renders ${query || 'the default URL'}`, () => {
    const markup = renderAt(ShapeThenStyle, '/shape-then-style/', query);
    assert.match(markup, /<main\b[^>]*class="drawing-desk"/);
    assert.match(markup, passHeading);
    assert.match(markup, /<details class="feature-hints"><summary>Feature hints.*?<\/summary><p>[^<]+<\/p>/);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|\[object/);
    if (expected) assert.match(markup, expected);
  });
}

test('Shape Then Style party recap', () => {
  const recap = (query) => renderAt(ShapeThenStyle, '/shape-then-style/', query)
    .match(/<ol\b[^>]*class="card-recap"[^>]*>.*?<\/ol>/)?.[0];
  const done = recap('?seed=113436&draw=0.0.0');
  assert.ok(done);
  assert.match(done, /aria-label="Card recap"/);
  assert.match(done, /Teapot.*Fern.*Moth/);
  assert.equal(done.match(/<li\b/g).length, 3);
  assert.match(done, /Artist 1.*Artist 2.*Artist 3/);
  const stub = { sessionStorage: { getItem: () => '{"mode":"party","players":4,"round":2}' } };
  const staged = renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436&draw=0.0.0', stub)
    .match(/<ol\b[^>]*class="card-recap"[^>]*>.*?<\/ol>/)[0];
  assert.match(staged, /Artist 2.*Teapot.*Artist 3.*Fern.*Artist 4.*Moth/);
  assert.equal(recap('?seed=113436'), undefined);
  assert.equal(recap('?exercise=warmup'), undefined);
});

test('Shape Then Style survives missing or blocked sessionStorage and restores the table', () => {
  const shape = (extra) => renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436', extra);
  const blocked = { sessionStorage: { getItem() { throw new Error('blocked'); } } };
  for (const markup of [shape(), shape(blocked)]) {
    assert.match(markup, passHeading);
    assert.match(markup, /Artist 1/);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|\[object/);
  }
  const stub = { sessionStorage: { getItem: () => '{"mode":"party","players":4,"round":2}' } };
  const markup = shape(stub);
  assert.match(markup, /Artist 2/);
  assert.match(markup, /Round 2/);
});

test('Shape Then Style shows the pass timer only when the table turns it on', () => {
  const shape = (table) => renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436',
    { sessionStorage: { getItem: () => JSON.stringify({ mode: 'party', players: 3, round: 1, ...table }) } });
  for (const mode of ['party', 'solo']) {
    const on = shape({ mode, timer: 3 });
    const select = on.match(/<label class="timer-setting">Pass timer <select[^>]*>(.*?)<\/select>/)?.[1];
    assert.ok(select, `${mode} table bar has a Pass timer select`);
    assert.match(select, /<option value="3" selected="">3 min<\/option>/);
    assert.match(select, /<option value="0">Off<\/option>/);
    const actions = on.match(/<div class="prompt-actions">.*?<\/div>/)[0];
    assert.match(actions, /<span class="pass-clock">3:00<\/span>/);
    assert.match(actions, /<button type="button" aria-label="Start pass timer for Overarching">Start<\/button>/);
    assert.match(actions, /aria-label="Reset pass timer for Overarching">Reset<\/button>/);
    const off = shape({ mode, timer: 0 });
    assert.match(off, /<option value="0" selected="">Off<\/option>/);
    assert.doesNotMatch(off, />Start<|pass-clock|Reset pass timer/);
  }
  assert.doesNotMatch(shape({ timer: 3 }).split('class="drawing-print"')[1], /pass-clock|3:00|timer/i);
});

test('Shape Then Style solo status omits the round', () => {
  const status = (mode) => renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436',
    { sessionStorage: { getItem: () => JSON.stringify({ mode, players: 3, round: 4 }) } })
    .match(/<p class="sr-only" role="status"[^>]*>(.*?)<\/p>/s)?.[1];
  const solo = status('solo').replace(/<!--.*?-->/g, '');
  assert.doesNotMatch(solo, /Round \d/);
  const party = status('party').replace(/<!--.*?-->/g, '');
  assert.match(party, /Round 4\. Pass 1\. Artist 1\./);
});

test('Shape Then Style party mode uses stored player names in the heading, handoff, status, recap and print', () => {
  const shape = (query, names) => renderAt(ShapeThenStyle, '/shape-then-style/', query,
    { sessionStorage: { getItem: () => JSON.stringify({ mode: 'party', players: 3, round: 2, names }) } })
    .replace(/<!--.*?-->/g, '');
  const names = ['Ana', ' Bo Lee ', ''];
  const first = shape('?seed=113436', names);
  assert.match(first, /<h2 id="heading-0" class="pass-heading">Pass 1 of 3 · Bo Lee</);
  assert.match(first, /Pass the paper to Artist 3 · reveal mid detail/);
  assert.match(first.match(/<p class="sr-only" role="status"[^>]*>(.*?)<\/p>/s)[1], /^Round 2\. Pass 1\. Bo Lee\. /);
  const fields = [...first.matchAll(/<label>Artist (\d)<span class="sr-only"> name<\/span> (<input [^>]*>)<\/label>/g)]
    .map(([, seat, input]) => {
      assert.match(input, /type="text"/);
      assert.match(input, /maxLength="24"/i);
      return `${seat}:${input.match(/value="([^"]*)"/)?.[1]}`;
    });
  assert.deepEqual(fields, ['1:Ana', '2:Bo Lee', '3:'], 'one name field per player, filled from storage');
  const second = shape('?seed=113436&draw=0.0', names);
  assert.match(second, /Pass the paper to Ana · reveal fine detail/);
  const done = shape('?seed=113436&draw=0.0.0', names);
  const recap = done.match(/<ol\b[^>]*class="card-recap"[^>]*>(.*?)<\/ol>/)[1];
  assert.deepEqual([...recap.matchAll(/<li>Pass \d · ([^·]+) · /g)].map(([, who]) => who), ['Bo Lee', 'Artist 3', 'Ana']);
  const printed = [...done.split('class="drawing-print"')[1].matchAll(/<h2>([^<]*)<\/h2>/g)].map(([, text]) => text);
  assert.deepEqual(printed, ['Pass 1 of 3 · Bo Lee', 'Pass 2 of 3 · Artist 3', 'Pass 3 of 3 · Ana']);
  // Names never reach the card link, the replay line or solo output.
  assert.doesNotMatch(done.split('Replay ')[1].split('</p>')[0], /Ana|Bo|names/);
  const solo = renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436&draw=0.0.0',
    { sessionStorage: { getItem: () => JSON.stringify({ mode: 'solo', players: 3, round: 2, names }) } });
  assert.doesNotMatch(solo, /Ana|Bo Lee|party-names/);
  // With every name blank the party labels read exactly as before.
  const blank = shape('?seed=113436&draw=0.0.0', ['', '  ']);
  assert.equal(blank.replace(/<details class="party-names">.*?<\/details>/, ''),
    shape('?seed=113436&draw=0.0.0').replace(/<details class="party-names">.*?<\/details>/, ''));
});

test('Shape Then Style print sheet carries the replay path and seed', () => {
  const markup = renderAt(ShapeThenStyle, '/shape-then-style/', '?seed=113436');
  const sheet = markup.split('class="drawing-print"')[1];
  assert.ok(sheet.includes('/shape-then-style/?seed=113436'));
  assert.doesNotMatch(sheet, /undefined/);
  const printed = (mode, query = '?seed=113436') => renderAt(ShapeThenStyle, '/shape-then-style/', query,
    { sessionStorage: { getItem: () => JSON.stringify({ mode, players: 4, round: 2 }) } })
    .split('class="drawing-print"')[1].split('<footer')[0].replace(/<!--.*?-->/g, '');
  const party = printed('party');
  assert.match(party, /<h2>Pass 1 of 3 · Artist 2<\/h2>/);
  assert.match(party, /<p>All entities · Three passes · Round 2 · Seed 113436<\/p>/);
  const solo = printed('solo');
  assert.match(solo, /<h2>Pass 1 of 3<\/h2>/);
  assert.match(solo, /<p>All entities · Three passes · Seed 113436<\/p>/);
  assert.doesNotMatch(solo, /Artist \d|Round \d/);
  const headings = (mode) => [...printed(mode, '?seed=113436&draw=0.0.0').matchAll(/<h2>([^<]*)<\/h2>/g)].map(([, text]) => text);
  assert.deepEqual(headings('party'), ['Pass 1 of 3 · Artist 2', 'Pass 2 of 3 · Artist 3', 'Pass 3 of 3 · Artist 4']);
  assert.deepEqual(headings('solo'), ['Pass 1 of 3', 'Pass 2 of 3', 'Pass 3 of 3']);
  assert.match(printed('solo', '?seed=113436&wildness=wild'), /<p>All entities · Three passes · Distant tags · Seed 113436<\/p>/);
  assert.match(printed('party', '?seed=113436&wildness=wild'), /<p>All entities · Three passes · Distant tags · Round 2 · Seed 113436<\/p>/);
  assert.match(printed('solo', '?seed=113436&exercise=warmup&wildness=wild'), /<p>All entities · Silhouette warmup · Seed 113436<\/p>/);
  const summary = (query) => renderAt(ShapeThenStyle, '/shape-then-style/', query)
    .split('<summary>Drawing options <span>')[1].split('</span>')[0].replace(/<!--.*?-->/g, '');
  assert.equal(summary('?seed=113436'), 'All entities · Three passes');
  assert.equal(summary('?seed=113436&wildness=echo'), 'All entities · Three passes · Similar tags');
  assert.equal(summary('?seed=113436&exercise=warmup&wildness=echo'), 'All entities · Silhouette warmup');
});

test('Lobber sliders announce values in the selected units', () => {
  const texts = (query) => [...renderLobber(query).matchAll(/<input type="range"[^>]*>/g)]
    .map((m) => m[0].match(/aria-valuetext="([^"]*)"/)?.[1]);
  const shown = PARAM_SPECS.filter((s) => !s.ballisticOnly).length;
  for (const [query, length, mass] of [['', ' m', ' kg'], ['?u=imp', ' ft', ' lb']]) {
    const t = texts(query);
    assert.equal(t.length, shown, query);
    assert.ok(t.every((v) => v && !/NaN|undefined/.test(v)), query);
    assert.ok(t.some((v) => v.endsWith(length)), query);
    assert.ok(t.some((v) => v.endsWith(mass)), query);
    assert.ok(t.some((v) => v.endsWith('°')) && t.some((v) => v.endsWith('×')), query);
  }
  assert.ok(texts('?u=imp').every((v) => !/ (m|kg)$/.test(v)));
});

test('Lobber imperial sliders run in lb and ft', () => {
  const tag = (query) => renderLobber(query).match(/<input type="range" aria-label="Counterweight slider"[^>]*>/)[0];
  const attr = (t, a) => t.match(new RegExp(` ${a}="([^"]*)"`))[1];
  const imp = tag('?u=imp&counterWeight=500');
  assert.deepEqual(['min', 'max', 'step'].map((a) => attr(imp, a)), ['30', '4400', '10']);
  assert.equal(attr(imp, 'value'), '1102.31');
  const met = tag('?counterWeight=500');
  assert.deepEqual(['min', 'max', 'step', 'value'].map((a) => attr(met, a)), ['10', '2000', '10', '500']);
});

test('Lobber diagram markers scale with wide views', () => {
  const view = (q) => {
    const markup = renderLobber(q);
    const vb = markup.match(/<svg viewBox="([^"]+)"/)[1].split(' ').map(Number);
    const h = Number(markup.match(/height="([^"]+)" fill="#f59e0b"/)[1]);
    return { vb, h };
  };
  const wide = view('?enableRelease=1&counterWeight=2000&startAngle=80&landingZoneMultiplier=2');
  assert.ok(wide.h / wide.vb[3] >= 0.015, `band ratio ${wide.h / wide.vb[3]}`);
  assert.equal(view('').h, 0.35);
});

test('Lobber shows the reachable release angle only in ballistic mode', () => {
  const ballistic = renderLobber('?enableRelease=1');
  assert.match(ballistic, /Reachable up to 62\.5° with this setup/);
  assert.match(ballistic, /aria-describedby="f-releaseAngle-range f-releaseAngle-reach"/);
  assert.doesNotMatch(renderLobber(''), /Reachable up to|Every angle is reachable/);
});

test('Lobber fields start with no out-of-range note or aria-invalid', () => {
  for (const q of ['', '?u=imp&armLength=1', '?enableRelease=1&armLength=12']) {
    const markup = renderLobber(q);
    assert.doesNotMatch(markup, /aria-invalid|-note"|leaving the field uses/, q);
    assert.match(markup, /aria-describedby="f-armLength-range"/, q);
  }
});


test('Lobber draws a drop path in pendulum mode only', () => {
  const pendulum = renderLobber('');
  assert.equal(pendulum.match(/data-drop/g)?.length >= 1, true);
  assert.match(pendulum, /dropping [^"]* from the swing apex/);
  const ballistic = renderLobber('?enableRelease=1&counterWeight=1000&releaseAngle=30');
  assert.doesNotMatch(ballistic, /data-drop|dropping/);
  assert.match(ballistic.match(/aria-label="(Side view[^"]*)"/)[1], /released at .* peaking at /);
  const underground = renderLobber('?fulcrumHeight=1&armLength=12&slingLength=6');
  assert.doesNotMatch(underground, /dropping -|data-drop/);
  const r = computeLobber(fromQuery('?counterWeight=2000').params);
  const label = renderLobber('?counterWeight=2000').match(/aria-label="(Side view[^"]*)"/)[1];
  assert.ok(label.includes(`dropping ${fmt(r.maxHeight, 'length', 'metric')} from`), label);
  for (const markup of [pendulum, ballistic]) assert.doesNotMatch(markup, /NaN|undefined/);
});

test('Lobber default landing-zone label stays start-anchored at the zone', () => {
  const markup = renderLobber('');
  assert.match(markup, /<text x="[\d.]+"[^>]*text-anchor="start"[^>]*>landing zone /);
  assert.doesNotMatch(markup, /text-anchor="end"[^>]*>landing zone /);
});

test('Lobber draws one faint max-height guide at default, labelled in the selected units', () => {
  const guides = (q) => [...renderLobber(q).matchAll(/<g data-guide="(\w+)">(.*?)<\/g>/g)].map(([, id, inner]) => ({
    id,
    line: inner.match(/<line [^>]*>/)?.[0],
    label: inner.match(/text-anchor="end"[^>]*>([^<]*)<\/text>/)?.[1],
  }));
  const metric = guides('');
  assert.equal(renderLobber('').match(/data-guide=/g).length, 1);
  assert.deepEqual(metric.map((g) => [g.id, g.label]), [['caution', 'caution 5.0 m']]);
  assert.match(metric[0].line, /stroke="#d97706"/);
  assert.match(metric[0].line, /stroke-dasharray="[\d.]+ [\d.]+"/);
  assert.deepEqual(guides('?u=imp').map((g) => g.label), ['caution 16.4 ft']);
  const high = guides('?enableRelease=1&counterWeight=2000&startAngle=80');
  assert.deepEqual(high.map((g) => [g.id, g.label]), [['caution', 'caution 5.0 m'], ['danger', 'danger 10.0 m']]);
  assert.match(high[1].line, /stroke="#dc2626"/);
  assert.deepEqual(guides('?fulcrumHeight=1&armLength=12&slingLength=6'), []);
});

test('Lobber draws a distance scale along the water line in the selected units', () => {
  const scale = (q) => {
    const markup = renderLobber(q);
    const ticks = [...markup.matchAll(/<g data-tick="([^"]*)">(.*?)<\/g>/g)];
    assert.ok(ticks.length >= 3 && ticks.length <= 8, `${q || 'default'}: ${ticks.length} ticks`);
    for (const [g] of ticks) assert.doesNotMatch(g, /NaN|undefined|Infinity/);
    return ticks.map(([, value, inner]) => ({ value, label: inner.match(/text-anchor="middle"[^>]*>([^<]*)<\/text>/)?.[1] }));
  };
  const metric = scale('');
  assert.deepEqual(metric.map((t) => t.value), ['0', '2', '4', '6', '8', '10']);
  assert.deepEqual(metric.map((t) => t.label), ['0 m', '2 m', '4 m', '6 m', '8 m', '10 m']);
  const imperial = scale('?u=imp');
  assert.deepEqual(imperial.map((t) => t.label), ['0 ft', '10 ft', '20 ft', '30 ft']);
  const ballistic = scale('?u=imp&enableRelease=1&counterWeight=1000&releaseAngle=30').filter((t) => t.label);
  assert.ok(ballistic.length >= 2 && ballistic.every((t) => / ft$/.test(t.label)), JSON.stringify(ballistic));
});

test('Lobber marks the counterweight below water only when it collides', () => {
  const danger = (q) => [...renderLobber(q).matchAll(/<path[^>]*data-counterweight[^>]*>/g)].filter((m) => m[0].includes('data-danger'));
  assert.equal(danger('').length, 0);
  assert.ok(danger('?fulcrumHeight=3&armLength=12&armRatio=1.5').length > 0);
});

test('Lobber renders a diagram key that adds below-water only on collision', () => {
  const keys = (q) => {
    const markup = renderLobber(q);
    const block = markup.match(/<ul[^>]*data-testid="diagram-key"[\s\S]*?<\/ul>/)[0];
    assert.doesNotMatch(block, /NaN|undefined/);
    return [...block.matchAll(/data-key="(\w+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual(keys(''), ['arc', 'drop', 'counterweight', 'guide']);
  assert.ok(keys('?fulcrumHeight=3&armLength=12&armRatio=1.5').includes('below'));
  assert.ok(!keys('?fulcrumHeight=1&armLength=12&slingLength=6').includes('guide'));
});

test('Lobber compact summary bar is aria-hidden and hidden on first paint', () => {
  for (const query of ['', '?u=imp', undergroundQuery]) {
    const markup = renderLobber(query);
    const bar = markup.match(/<div[^>]*data-testid="summary-bar"[^>]*>/);
    if (bar) assert.match(bar[0], /aria-hidden="true"/);
    assert.ok(!bar || /hidden/.test(bar[0]));
    assert.doesNotMatch(markup, /NaN|undefined/);
  }
});

const printSheet = (markup) => markup.match(/<section class="lobber-print"[\s\S]*?<\/section>/)?.[0];

const sweepChart = (markup) => markup.match(/<section aria-label="Sweep chart"[\s\S]*?<\/section>/)?.[0];

test('Lobber sweep chart sits below the energy bar and above Model details, after the diagram', () => {
  for (const query of ['', '?u=imp', ...ballisticQueries, undergroundQuery]) {
    const markup = renderLobber(query);
    const label = query || 'default URL';
    const chart = sweepChart(markup);
    assert.ok(chart, label);
    assert.doesNotMatch(chart, /NaN|undefined|Infinity|\[object/, label);
    const at = (s) => markup.indexOf(s);
    assert.ok(at('data-testid="energy-budget"') < at('data-testid="sweep-chart"'), `${label}: below the energy bar`);
    assert.ok(at('data-testid="sweep-chart"') < at('data-testid="model-details"'), `${label}: above Model details`);
    const diagram = at('<svg viewBox=');
    assert.ok(diagram >= 0 && diagram < at('data-testid="sweep-chart"'), `${label}: the diagram stays the first <svg viewBox>`);
    assert.equal(markup.match(/<svg viewBox="[^"]+"/)[0], markup.match(/<svg [^>]*viewBox="[^"]+"/)[0], `${label}: no svg viewBox before the diagram`);
    // Print hides every .lobber-results child but .lobber-diagram: the chart is its own child, after the energy bar.
    assert.match(markup, /<\/section><section aria-label="Sweep chart" data-testid="sweep-chart" class="lobber-sweep /, `${label}: sibling of the energy bar`);
    assert.ok(at('class="lobber-diagram') < at('data-testid="energy-budget"'), label);
    assert.ok(!printSheet(markup).includes('Sweep chart'), `${label}: not in the print sheet`);

    // Two labelled selects: Vary (shown fields, Counterweight first choice) and Readout (Peak G).
    assert.match(chart, /<label for="sweep-vary"[^>]*>Vary<\/label><select id="sweep-vary"/, label);
    assert.match(chart, /<label for="sweep-metric"[^>]*>Readout<\/label><select id="sweep-metric"/, label);
    const options = (id) => [...chart.match(new RegExp(`<select id="${id}"[\\s\\S]*?</select>`))[0].matchAll(/<option value="([^"]+)"( selected="")?>([^<]+)</g)];
    const { params } = fromQuery(query);
    const vary = options('sweep-vary');
    assert.deepEqual(vary.map((o) => o[1]), PARAM_SPECS.filter((s) => !s.ballisticOnly || params.enableRelease).map((s) => s.key), label);
    assert.deepEqual(vary.filter((o) => o[2]).map((o) => o[1]), ['counterWeight'], label);
    const readout = options('sweep-metric');
    assert.deepEqual(readout.map((o) => o[3]), ['Peak G', 'Max height above water', 'Impact speed'], label);
    assert.deepEqual(readout.filter((o) => o[2]).map((o) => o[1]), ['peakG'], label);

    const svg = chart.match(/<svg role="img" aria-label="([^"]+)" viewBox="([^"]+)"/);
    assert.ok(svg, `${label}: chart svg is an image with a label`);
    assert.ok(svg[2].split(/\s+/).map(Number).every(Number.isFinite), label);
    assert.match(svg[1], /^Peak G as Counterweight goes from /, label);
    assert.match(svg[1], query.includes('u=imp') ? / lb/ : / kg/, label);
    assert.doesNotMatch(svg[1], query.includes('u=imp') ? / kg/ : / lb/, label);
    // Axis end labels: the counterweight slider range in the selected units.
    const ends = query.includes('u=imp') ? ['22 lb', '4409 lb'] : ['10 kg', '2000 kg'];
    for (const end of ends) assert.ok(chart.includes(`>${end}</text>`), `${label}: axis label ${end}`);
    assert.match(chart, /<path d="M[^"]+" fill="none" stroke="#292524"/, `${label}: line`);
  }
});

// Changing the selects is covered by tests/trebuchet.browser.html; here the chart must add nothing to the share link.
test('Lobber sweep chart marks the current setting and leaves the share link alone', () => {
  const markup = renderLobber('?counterWeight=1500');
  const label = sweepChart(markup).match(/aria-label="([^"]+)" viewBox/)[1];
  assert.match(label, /Current setting 1500 kg\./);
  assert.ok(printSheet(markup).includes('Share link: /trebuchet/?counterWeight=1500</p>'));
});

// Danger design warnings are hatched over the chart and named in its label, whatever the band says.
test('Lobber sweep chart hatches and names the ranges where a danger design warning fires', () => {
  const svgLabel = (chart) => chart.match(/<svg role="img" aria-label="([^"]+)" viewBox="([^"]+)"/);
  // Fulcrum 5 m: the swing hits the ground at every counterweight.
  for (const [query, unit] of [['?fulcrumHeight=5', 'kg'], ['?fulcrumHeight=5&u=imp', 'lb']]) {
    const chart = sweepChart(renderLobber(query));
    assert.match(chart, /<g data-testid="sweep-danger">/, query);
    assert.match(chart, /<rect x="58" y="8" width="252" height="140" fill="url\(#sweep-danger-hatch\)"/, `${query}: hatched across the plot`);
    assert.match(chart, />Hatched: a danger design warning fires<\/text>/, `${query}: key`);
    const [, label, viewBox] = svgLabel(chart);
    assert.match(label, /; a danger design warning fires across the whole range\. Current setting /, query);
    assert.doesNotMatch(label, unit === 'kg' ? / lb\b/ : / kg\b/, `${query}: selected units only`);
    assert.equal(viewBox, '0 0 320 202', `${query}: room for the key`);
    for (const x of [...chart.matchAll(/<rect x="([\d.]+)"[^>]* width="([\d.]+)"/g)]) assert.ok(Number(x[1]) + Number(x[2]) <= 320, `${query}: inside the viewBox`);
  }
  // Default: only the top of the counterweight range swings past horizontal, so only that is hatched.
  const chart = sweepChart(renderLobber(''));
  const cols = [...chart.matchAll(/<rect x="([\d.]+)" y="8" width="([\d.]+)" height="140" fill="url\(#sweep-danger-hatch\)"/g)];
  assert.equal(cols.length, 1);
  assert.ok(Number(cols[0][1]) > 150 && Math.abs(Number(cols[0][1]) + Number(cols[0][2]) - 310) < 0.05, 'hatched from about 955 kg to the end');
  assert.match(svgLabel(chart)[1], /a danger design warning fires above near \d+ kg\./);
  // A heavy rider never swings past horizontal: no warning, no hatching, no key.
  const clear = sweepChart(renderLobber('?projectileWeight=120'));
  assert.doesNotMatch(clear, /sweep-danger|Hatched|design warning/);
  assert.equal(svgLabel(clear)[2], '0 0 320 186');
});

test('Lobber has a Print button and a print sheet with the summary, bands and share link', () => {
  const cases = [
    ['', '/trebuchet/', / kg</, / lb</],
    ['?enableRelease=1&u=imp', '/trebuchet/?enableRelease=1&u=imp', / lb</, / kg</],
  ];
  for (const [query, link, unit, otherUnit] of cases) {
    const markup = renderLobber(query);
    const label = query || 'default URL';
    assert.match(markup, /<button type="button"[^>]*>Print<\/button>/, label);
    const sheet = printSheet(markup);
    assert.ok(sheet, label);
    const text = sheet.replace(/<!-- -->/g, '').replace(/&amp;/g, '&');
    const { params, system } = fromQuery(query);
    const r = computeLobber(params);
    const summary = markup.match(/data-testid="summary">([^<]*)</)[1];
    assert.ok(summary.length && text.includes(`<strong>${summary}</strong>`), `${label}: summary`);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const [metric, band] of Object.entries(r.bands)) {
      // Label, band word and margin all sit in that readout's own row.
      const row = new RegExp(`<th scope="row">${esc(SAFETY_BANDS[metric].label)}</th><td>[^<]+</td>`
        + `<td>[^<]*\\b${LEVEL_TEXT[band.level]}</td><td>${esc(marginText(metric, band, system))}</td>`);
      assert.match(text, row, `${label}: ${metric}`);
    }
    assert.ok(text.includes(`Share link: ${link}</p>`), `${label}: share link`);
    assert.match(text, /Never launch a person/, label);
    assert.ok(text.includes(clearZoneText(r, system)), `${label}: clear zone`);
    assert.match(text, unit, label);
    assert.doesNotMatch(text, otherUnit, label);
    assert.equal(text.includes('Release angle (from vertical)'), params.enableRelease, `${label}: release angle row`);
    assert.doesNotMatch(sheet, /<input|<button|NaN|undefined/, label);
  }
  assert.match(printSheet(renderLobber(undergroundQuery)), /Design warnings[\s\S]*DANGER: /);
  assert.doesNotMatch(printSheet(renderLobber('')), /Design warnings/);
});

test('Lobber print sheet ends with a sandbag test log', () => {
  const logOf = (query) => {
    const sheet = printSheet(renderLobber(query)).replace(/<!-- -->/g, '');
    const log = sheet.match(/<table class="lobber-print-log">[\s\S]*<\/table><\/section>$/)?.[0];
    assert.ok(log, `${query || 'default URL'}: log is the last thing in the print sheet`);
    const rows = [...log.matchAll(/<tr( class="([^"]*)")?>([\s\S]*?)<\/tr>/g)]
      .map(([, , cls, cells]) => ({ cls, cells: [...cells.matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((m) => m[1]) }));
    return { log, rows };
  };
  for (const [query, unit] of [['', 'm'], ['?u=imp', 'ft']]) {
    const { log, rows } = logOf(query);
    const { params, system } = fromQuery(query);
    const r = computeLobber(params);
    assert.match(log, /<caption>Sandbag test log<\/caption>/, query);
    assert.deepEqual(rows[0].cells, ['Run', `Landing distance (${unit})`, `Max height (${unit})`, 'Peak g (phone)', 'Notes'], query);
    const predicted = rows.filter((row) => row.cls === 'lobber-print-predicted');
    const runs = rows.filter((row) => row.cls === 'lobber-print-run');
    assert.equal(predicted.length, 1, query);
    assert.equal(rows.length, 5, `${query}: header, predicted and three runs only`);
    assert.deepEqual(predicted[0].cells, ['Predicted', landingText(r, system),
      bandValueText('maxHeight', r.bands.maxHeight, system), bandValueText('peakG', r.bands.peakG, system), ''], query);
    // The landing cell is the same string the summary prints.
    assert.ok(summaryLine(r, system).startsWith(`Lands at ${predicted[0].cells[1]} at `), query);
    assert.ok(predicted[0].cells[1].endsWith(` ${unit}`) && predicted[0].cells[2].endsWith(` ${unit}`), query);
    assert.deepEqual(runs.map((row) => row.cells), [1, 2, 3].map((n) => [String(n), '', '', '', '']), query);
  }
  const { rows } = logOf(undergroundQuery);
  const predicted = rows.find((row) => row.cls === 'lobber-print-predicted').cells;
  const under = fromQuery(undergroundQuery);
  const peakG = bandValueText('peakG', computeLobber(under.params).bands.peakG, under.system);
  // Landing and max height read N/A here; Peak G still follows its own readout.
  assert.deepEqual(predicted, ['Predicted', 'N/A', 'N/A', peakG, '']);
  // On screen the sheet stays hidden, and the log is nowhere outside it.
  const markup = renderLobber('');
  assert.equal(markup.split('Sandbag test log').length, 2);
  assert.match(markup, /<section class="lobber-print" hidden=""/);
});
