// Re-captures the Kid Lobber preview images from the current build:
//   public/screens/trebuchet.png  (landing-page screenshot, size from src/pages.js)
//   public/og-trebuchet.png       (Kid Lobber share image, 1200x630)
//   public/og.png                 (site share image, 1200x630)
//
// Usage: npm run build && node scripts/capture-previews.mjs [--compose-only]
// --compose-only skips the capture and rebuilds the share images from the committed
// screenshot.
// Needs a local Chrome or Chromium (set CHROME_PATH to override). No npm dependencies:
// the built site is served in-process and Chrome is driven over the DevTools protocol.
//
// The screenshot is cropped from the default URL so it always spans the safety readouts
// down to the diagram key, which includes the water line, landing zone and distance scale.
// The share images keep their existing artwork (title text, other cards) and only the
// Kid Lobber screenshot window is replaced with the new crop.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pages } from '../src/pages.js';

const lobber = pages.find(({ slug }) => slug === 'trebuchet');

export const capture = {
  path: lobber.path,
  out: `public${lobber.shot}`,
  width: lobber.shotWidth,
  height: lobber.shotHeight,
  // 1024 px is the narrowest two-column layout, so the readouts, the full diagram and
  // its key fit in one 1.6:1 frame next to the settings panel.
  viewport: 1024,
  // The crop spans the page content horizontally and runs from the top of the first
  // element to the bottom of the last one, then grows to the screenshot's aspect ratio.
  across: '#lobber-content > header',
  from: 'section[aria-label="Safety readouts"]',
  to: '[data-testid="diagram-key"]',
  padding: 4,
};

// Screenshot windows inside the existing share images, in image pixels: the screenshot
// is drawn at 0.62x inside the framed panel of og-trebuchet.png and at 0.421x in the
// Kid Lobber card of og.png, where the card clips the last two rows (top-aligned cover).
export const composites = [
  { file: 'public/og-trebuchet.png', width: 1200, height: 630, window: { x: 523, y: 83, width: 620, height: 387.5 } },
  { file: 'public/og.png', width: 1200, height: 630, window: { x: 115, y: 196, width: 421, height: 261 } },
];

const root = new URL('../', import.meta.url);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launchChrome() {
  const profile = await mkdtemp(join(tmpdir(), 'capture-previews-'));
  const candidates = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : ['google-chrome', 'chromium', 'chromium-browser'];
  for (const bin of candidates) {
    const child = spawn(bin, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
      '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
      `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    const ws = await new Promise((resolve) => {
      let log = '';
      const timer = setTimeout(() => { child.kill(); resolve(); }, 20000);
      child.on('error', () => resolve());
      child.on('exit', () => { clearTimeout(timer); resolve(); });
      child.stderr.on('data', (chunk) => {
        log += chunk;
        const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    if (ws) return { child, ws, profile };
  }
  await rm(profile, { recursive: true, force: true });
  throw new Error('Could not start Chrome. Install Chrome/Chromium or set CHROME_PATH.');
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error(`Could not connect to Chrome at ${url}`)), { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const settle = (id, error, result) => {
    const handler = pending.get(id);
    if (!handler) return;
    pending.delete(id);
    clearTimeout(handler.timer);
    if (error) handler.reject(new Error(`${handler.method}: ${error}`));
    else handler.resolve(result);
  };
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    settle(message.id, message.error?.message, message.result);
  });
  socket.addEventListener('close', () => {
    for (const id of [...pending.keys()]) settle(id, 'Chrome closed the connection');
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => settle(id, 'timed out after 30 s'), 30000);
    pending.set(id, { resolve, reject, method, timer });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  return { page: (method, params) => send(method, params, sessionId), close: () => socket.close() };
}

async function evaluate(page, expression) {
  const { result, exceptionDetails } = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function setViewport(page, width, height, deviceScaleFactor) {
  await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
}

// Grows a box to the target aspect ratio around its centre.
export function fitAspect(box, aspect) {
  let { x, y, width, height } = box;
  if (width / height < aspect) {
    const grown = height * aspect;
    x -= (grown - width) / 2;
    width = grown;
  } else {
    const grown = width / aspect;
    y -= (grown - height) / 2;
    height = grown;
  }
  return { x, y, width, height };
}

async function captureShot(page, origin) {
  const { viewport, across, from, to, padding, width, height } = capture;
  await setViewport(page, viewport, 1400, 2);
  await page('Page.navigate', { url: new URL(capture.path, origin).href });
  await sleep(500);
  const bounds = await evaluate(page, `(async () => {
    await new Promise((resolve) => document.readyState === 'complete' ? resolve() : addEventListener('load', resolve, { once: true }));
    await document.fonts.ready;
    if (location.search) throw new Error('Not at the default URL: ' + location.search);
    document.activeElement?.blur();
    const box = (selector) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error('Missing ' + selector);
      return el.getBoundingClientRect();
    };
    const side = box(${JSON.stringify(across)}), a = box(${JSON.stringify(from)}), b = box(${JSON.stringify(to)});
    return { x: side.left, y: a.top + scrollY, width: side.width, height: b.bottom - a.top, pageWidth: innerWidth };
  })()`);
  const padded = { x: bounds.x - padding, y: bounds.y - padding, width: bounds.width + 2 * padding, height: bounds.height + 2 * padding };
  const clip = fitAspect(padded, width / height);
  if (clip.x < 0 || clip.x + clip.width > bounds.pageWidth) throw new Error(`Crop ${JSON.stringify(clip)} leaves the page`);
  const { data } = await page('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true });
  return { png: Buffer.from(data, 'base64'), clip };
}

// Draws layers onto a fixed-size canvas page and screenshots it at 1x.
async function compose(page, width, height, layers) {
  await setViewport(page, width, height, 1);
  await page('Page.navigate', { url: 'about:blank' });
  await sleep(100);
  const html = layers.map(({ png, x, y, w, h }) =>
    `<img src="data:image/png;base64,${png.toString('base64')}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:cover;object-position:top">`).join('');
  await evaluate(page, `(async () => {
    document.documentElement.style.cssText = 'margin:0;overflow:hidden';
    document.body.style.cssText = 'margin:0';
    document.body.innerHTML = ${JSON.stringify(html)};
    await Promise.all([...document.images].map((img) => img.decode()));
  })()`);
  const { data } = await page('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
  return Buffer.from(data, 'base64');
}

export function pngSize(buffer) {
  if (buffer.subarray(1, 4).toString() !== 'PNG') throw new Error('Not a PNG');
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
}

async function writeChecked(file, png, width, height) {
  const [w, h] = pngSize(png);
  if (w !== width || h !== height) throw new Error(`${file} came out ${w}x${h}, expected ${width}x${height}`);
  await writeFile(new URL(file, root), png);
  console.log(`wrote ${file} (${w}x${h})`);
}

async function main(composeOnly) {
  // Only a fresh capture needs the built site; --compose-only works without dist/.
  let server;
  if (!composeOnly) {
    const { createStaticServer } = await import('../server.mjs');
    server = await createStaticServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  }
  const origin = server && `http://127.0.0.1:${server.address().port}`;
  let chrome;
  try {
    chrome = await launchChrome();
    const { page, close } = await connect(chrome.ws);
    await page('Page.enable');
    let raw;
    if (composeOnly) {
      // Re-compose the share images from the committed screenshot without a new capture.
      raw = await readFile(new URL(capture.out, root));
    } else {
      const captured = await captureShot(page, origin);
      raw = captured.png;
      console.log(`captured ${capture.path} at ${capture.viewport}px wide, crop ${JSON.stringify(captured.clip)}`);
      const shot = await compose(page, capture.width, capture.height, [{ png: raw, x: 0, y: 0, w: capture.width, h: capture.height }]);
      await writeChecked(capture.out, shot, capture.width, capture.height);
    }

    for (const { file, width, height, window: win } of composites) {
      const base = await readFile(new URL(file, root));
      const png = await compose(page, width, height, [
        { png: base, x: 0, y: 0, w: width, h: height },
        { png: raw, x: win.x, y: win.y, w: win.width, h: win.height },
      ]);
      await writeChecked(file, png, width, height);
    }
    close();
  } finally {
    chrome?.child.kill();
    server?.close();
    await sleep(200);
    if (chrome) await rm(chrome.profile, { recursive: true, force: true }).catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.includes('--compose-only'));
  process.exit(0);
}
