import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { pages } from '../src/pages.js';

let server;
let Lobber;
let Landing;

before(async () => {
  server = await createServer({
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, ws: false, watch: null },
  });
  ({ default: Lobber } = await server.ssrLoadModule('/src/Lobber.jsx'));
  ({ default: Landing } = await server.ssrLoadModule('/src/Landing.jsx'));
});

after(async () => {
  await server?.close();
});

const ballisticQueries = [
  '?enableRelease=1',
  '?enableRelease=1&releaseAngle=90&counterWeight=10',
];
const undergroundQuery = '?fulcrumHeight=1&armLength=12&slingLength=6';

function renderLobber(search) {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = {
    location: { search, pathname: '/trebuchet/' },
    history: { replaceState() {} },
  };
  try {
    return renderToStaticMarkup(createElement(Lobber));
  } finally {
    if (previousWindow) {
      Object.defineProperty(globalThis, 'window', previousWindow);
    } else {
      delete globalThis.window;
    }
  }
}

test('Lobber renders every URL state without NaN or undefined', () => {
  for (const query of ['', '?u=imp', ...ballisticQueries, undergroundQuery, '?armLength=abc&counterWeight=']) {
    const markup = renderLobber(query);
    const label = query || 'default URL';
    assert.match(markup, /data-testid="summary"/, label);
    assert.doesNotMatch(markup, /NaN|undefined|Infinity|\[object/, label);
  }
  assert.match(renderLobber('?u=imp'), / ft/);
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
