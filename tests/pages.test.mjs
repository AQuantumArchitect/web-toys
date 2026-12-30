import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pages, REPO_URL, HOME_URL, SITE_ORIGIN } from '../src/pages.js';
import { renderSitemap } from '../src/sitemap.js';
import { renderToyLinks, TOY_LINKS_MARKER } from '../src/toyLinks.js';
import tailwindConfig from '../tailwind.config.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const entries = ['index.html', '404.html', 'layers/index.html', ...pages.map(({ slug }) => `${slug}/index.html`)];

test('tailwind scans every entry page', () => {
  for (const file of entries) {
    const directory = dirname(file);
    const glob = directory === '.' ? './*.html' : `./${directory}/*.html`;
    assert.ok(tailwindConfig.content.includes(glob), `Tailwind must scan ${file}`);
  }
});

test('header illustration fragments exist in the referenced SVG', () => {
  const references = [...read('src/layers.jsx').matchAll(/<use(?=\s)[^>]*?\shref\s*=\s*(["'])(\/(?!\/)[^"'#\s]+)#([^"'\s]+)\1/g)];
  assert.ok(references.length, 'src/layers.jsx must reference SVG fragments in public/');

  for (const [, , path, fragment] of references) {
    const file = `public${path}`;
    assert.ok(statSync(new URL(`../${file}`, import.meta.url), { throwIfNoEntry: false })?.isFile(), `${file} is missing`);
    const ids = [...read(file).matchAll(/\sid\s*=\s*(["'])([^"']+)\1/g)].map(([, , id]) => id);
    assert.ok(ids.includes(fragment), `${file} is missing the fragment #${fragment} referenced by src/layers.jsx`);
  }
});

test('root-relative asset links in entry pages exist in public/', () => {
  const routes = new Set(['/', ...pages.map(({ path }) => path)]);
  for (const file of entries) {
    const links = read(file).matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi);
    for (const [, doubleQuoted, singleQuoted, unquoted] of links) {
      const link = (doubleQuoted ?? singleQuoted ?? unquoted).trim();
      if (!link.startsWith('/') || link.startsWith('//')) continue;

      const { pathname } = new URL(link, 'https://example.test');
      if (routes.has(pathname) || pathname.startsWith('/src/')) continue;

      const asset = new URL(`../public${pathname}`, import.meta.url);
      assert.ok(statSync(asset, { throwIfNoEntry: false })?.isFile(), `${file} references missing asset ${link}`);
    }
  }
});

test('relative Markdown links in README and docs resolve to repo files', () => {
  const root = new URL('../', import.meta.url);
  const docs = readdirSync(new URL('docs/', root), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => 'docs/' + entry.name);

  // Start at the end of the label so a linked image yields both destinations.
  const inlineTarget = /\]\(\s*(<[^>]+>|(?:[^()\s]|\([^()]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
  for (const file of ['README.md', ...docs]) {
    const source = new URL(file, root);
    for (const [, destination] of read(file).matchAll(inlineTarget)) {
      const target = destination.startsWith('<') ? destination.slice(1, -1) : destination;
      if (/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(target)) continue;

      const resolved = new URL(target.split(/[?#]/, 1)[0], source);
      assert.ok(
        resolved.href.startsWith(root.href) &&
          statSync(resolved, { throwIfNoEntry: false })?.isFile() &&
          realpathSync(resolved).startsWith(fileURLToPath(root)),
        `${file} references missing repo file ${target}`,
      );
    }
  }
});

test('landing lists both toys', () => {
  assert.deepEqual(pages.map((p) => p.slug), ['trebuchet', 'shape-then-style']);
});

test('the three pages render a shared footer with the site links and package version', () => {
  for (const file of ['Landing.jsx', 'Lobber.jsx', 'layers.jsx']) {
    const source = read(`src/${file}`);
    assert.match(source, /import SiteFooter from '\.\/SiteFooter\.jsx'/);
    assert.match(source, /<SiteFooter\b/, `${file} footer`);
  }

  const footer = read('src/SiteFooter.jsx');
  assert.match(footer, /href=\{HOME_URL\}>lukespooner\.com<\/a>/);
  assert.match(footer, /href=\{REPO_URL\}>Source<\/a>/);
  assert.match(footer, /href=\{`\$\{REPO_URL\}\/blob\/main\/LICENSE`\}>MIT License<\/a>/);
  assert.match(footer, /import \{ version \} from '\.\.\/package\.json'/);
  assert.match(footer, /<span>v\{version\}<\/span>/);
});

test('every toy has an entry HTML page and well-formed fields', () => {
  for (const p of pages) {
    assert.ok(p.name && p.pitch, `${p.slug} needs name and pitch`);
    assert.equal(p.path, `/${p.slug}/`);
    assert.ok(existsSync(new URL(`../${p.slug}/index.html`, import.meta.url)));
  }
});

test('renderSitemap lists the landing page and every toy path and skips /layers/ and 404', () => {
  const xml = renderSitemap(pages);
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  const locations = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url);
  assert.deepEqual(locations, [`${SITE_ORIGIN}/`, ...pages.map(({ path }) => SITE_ORIGIN + path)]);
  assert.ok(renderSitemap([{ path: '/a&b/' }]).includes(`<loc>${SITE_ORIGIN}/a&amp;b/</loc>`));
});

test('entry pages og:url, og:image, twitter:image, og:title and og:description agree with SITE_ORIGIN and pages.js', () => {
  for (const { slug, path } of [{ path: '/' }, ...pages]) {
    const file = slug ? `${slug}/index.html` : 'index.html';
    const html = read(file);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title, file);
    const meta = (key) => {
      const attr = key.startsWith('og:') ? 'property' : 'name';
      const content = html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]+)"`))?.[1];
      assert.ok(content, `${file} needs ${key}`);
      return content;
    };
    assert.equal(meta('og:url'), SITE_ORIGIN + path, file);
    assert.equal(new URL(meta('og:image')).origin, SITE_ORIGIN, file);
    assert.equal(meta('twitter:image'), meta('og:image'), file);
    assert.equal(meta('og:title'), title, file);
    assert.equal(meta('og:description'), meta('description'), file);
  }
});

test('every toy has a screenshot, an OG image and meta descriptions', async () => {
  const { readFileSync } = await import('node:fs');
  const root = (p) => new URL(`../${p}`, import.meta.url);
  assert.ok(existsSync(root('public/og.png')));
  for (const p of pages) {
    assert.ok(existsSync(root(`public${p.shot}`)), `${p.slug} screenshot`);
    assert.ok(existsSync(root(`public/og-${p.slug}.png`)), `${p.slug} OG image`);
    const html = readFileSync(root(`${p.slug}/index.html`), 'utf8');
    assert.match(html, /<meta name="description" content="[^"]{20,}[^."]\."/);
    assert.doesNotMatch(html, /\.\./);
    assert.match(html, new RegExp(`og-${p.slug}\\.png`));
  }
});

function pngSize(p) {
  const b = readFileSync(new URL(`../${p}`, import.meta.url));
  assert.equal(b.subarray(1, 4).toString(), 'PNG', `${p} is a PNG`);
  assert.equal(b.subarray(12, 16).toString(), 'IHDR', `${p} has an IHDR header`);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('preview images have the expected pixel sizes', () => {
  for (const p of ['public/og.png', 'public/og-trebuchet.png', 'public/og-shape-then-style.png']) {
    assert.deepEqual(pngSize(p), [1200, 630], p);
  }
});

test('toy screenshots match the sizes in pages.js', () => {
  for (const { shot, shotWidth, shotHeight } of pages) {
    const file = `public${shot}`;
    if (shot.endsWith('.png')) {
      assert.deepEqual(pngSize(file), [shotWidth, shotHeight], shot);
    } else {
      assert.ok(shot.endsWith('.svg'), `Unsupported screenshot format: ${shot}`);
      const root = read(file).match(/<svg(?=\s)[^>]*>/)?.[0];
      assert.ok(root, `${shot} has an SVG root element`);
      const width = root.match(/\swidth=["'](\d+)["']/)?.[1];
      const height = root.match(/\sheight=["'](\d+)["']/)?.[1];
      assert.deepEqual([Number(width), Number(height)], [shotWidth, shotHeight], shot);
    }
  }
});

test('the preview capture script writes the checked images at their checked sizes', async () => {
  const { capture, composites, fitAspect } = await import('../scripts/capture-previews.mjs');
  const lobber = pages.find(({ slug }) => slug === 'trebuchet');
  assert.equal(capture.path, lobber.path, 'captures the default URL');
  assert.equal(capture.out, `public${lobber.shot}`);
  assert.deepEqual([capture.width, capture.height], [lobber.shotWidth, lobber.shotHeight]);
  assert.deepEqual(pngSize(capture.out), [capture.width, capture.height]);
  // The crop must reach the diagram key, which sits below the water line, landing zone and scale.
  assert.equal(capture.to, '[data-testid="diagram-key"]');
  assert.match(read('src/toys/trebuchet/Diagram.jsx'), /data-testid="diagram-key"/);

  assert.deepEqual(composites.map(({ file }) => file).sort(), ['public/og-trebuchet.png', 'public/og.png']);
  for (const { file, width, height, window: win } of composites) {
    assert.deepEqual(pngSize(file), [width, height], file);
    assert.ok(win.x >= 0 && win.y >= 0 && win.x + win.width <= width && win.y + win.height <= height, `${file} window fits`);
    assert.ok(win.width >= 400, `${file} shows the screenshot at a readable size`);
  }

  const fitted = fitAspect({ x: 10, y: 20, width: 100, height: 100 }, 1.6);
  assert.deepEqual(fitted, { x: -20, y: 20, width: 160, height: 100 });
  assert.deepEqual(fitAspect({ x: 0, y: 0, width: 320, height: 100 }, 1.6), { x: 0, y: -50, width: 320, height: 200 });
});

test('404 page exists and is a build input', () => {
  assert.ok(existsSync(new URL('../404.html', import.meta.url)));
  assert.match(read('vite.config.js'), /resolve\(import\.meta\.dirname, '404\.html'\)/);
});

test('404 page has the required head tags and message', () => {
  const html = read('404.html');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1" \/>/);
  assert.match(html, /<meta name="robots" content="noindex" \/>/);
  assert.match(html, /That toy doesn't exist/);
  assert.match(html, /href="\/"/);
});

test('404 toy list is generated from pages.js', () => {
  const html = read('404.html');
  assert.ok(html.includes(TOY_LINKS_MARKER));
  assert.match(read('vite.config.js'), /renderToyLinks\(pages\)/);
  const list = renderToyLinks(pages);
  for (const p of pages) {
    assert.ok(list.includes(`href="${p.path}"`), `${p.slug} link`);
    assert.ok(list.includes(p.name), `${p.slug} name`);
    assert.ok(!html.includes(p.path), `${p.slug} must not be hand-copied`);
  }
});

test('404 page only links out to the repo and home', () => {
  const html = read('404.html').replace(TOY_LINKS_MARKER, () => renderToyLinks(pages));
  const urls = html.match(/https?:\/\/[^"'\s<>)]+/g) ?? [];
  assert.deepEqual(urls.sort(), [HOME_URL, REPO_URL].sort());
  assert.doesNotMatch(html, /(?:src|href)="\/\//);
});

test('every entry page explains that JavaScript is needed', () => {
  for (const file of ['index.html', ...pages.map((p) => `${p.slug}/index.html`)]) {
    const block = read(file).match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1];
    assert.ok(block, `${file} needs a noscript block`);
    assert.match(block, /JavaScript/);
    assert.ok(block.includes(`href="${REPO_URL}"`), `${file} repo link`);
    if (file.startsWith('shape-then-style/')) {
      assert.ok(block.includes(`href="${REPO_URL}/blob/main/docs/shape-then-style.md"`), 'rules link');
    }
  }
});

test('legacy drawing links forward the seed, pack and fragment to the new route', () => {
  const html = read('layers/index.html');
  assert.match(html, /location\.replace\('\/shape-then-style\/' \+ location\.search \+ location\.hash\)/);
  assert.match(html, /href="\/shape-then-style\/"/);
});

test('every public/screens file is referenced', async () => {
  const { join } = await import('node:path');
  const srcFiles = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) =>
    statSync(new URL(`../src/${f}`, import.meta.url)).isFile());
  const text = ['src/pages.js', 'README.md', ...entries, ...srcFiles.map((f) => join('src', f))].map(read).join('\n');
  for (const file of readdirSync(new URL('../public/screens', import.meta.url))) {
    assert.ok(text.includes(`screens/${file}`), `public/screens/${file} is not referenced by pages.js, an entry page, README.md or src/`);
  }
});
