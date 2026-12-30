import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { join, relative, resolve, sep } from 'node:path';
import { Duplex, PassThrough } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { compressibleTypes, contentTypeEntries, createStaticServer } from '../server.mjs';
import { pages, SITE_ORIGIN } from '../src/pages.js';

const server = await createStaticServer();
const readBuilt = (file) => readFile(new URL(`../dist/${file}`, import.meta.url));
const htmlPaths = ['/', '/trebuchet/', '/shape-then-style/', '/layers/', '/no-such-toy'];

async function exchange(path, method = 'GET', headers = {}) {
  // Use Node's HTTP parser and serializer without binding a network socket.
  const toClient = new PassThrough();
  const toServer = new PassThrough();
  const client = Duplex.from({ readable: toClient, writable: toServer });
  const connection = Duplex.from({ readable: toServer, writable: toClient });
  server.emit('connection', connection);

  const response = await new Promise((resolve, reject) => {
    request({
      path,
      method,
      headers: { Connection: 'close', ...headers },
      createConnection: () => client,
    }, resolve).on('error', reject).end();
  });
  return {
    status: response.statusCode,
    type: response.headers['content-type'],
    headers: response.headers,
    body: await buffer(response),
  };
}

test('serves each built page with HTTP 200', async () => {
  for (const path of ['/', '/trebuchet/', '/shape-then-style/', '/layers/']) {
    const response = await exchange(path);
    assert.equal(response.status, 200, path);
    assert.match(response.type, /^text\/html\b/);
    assert.deepEqual(response.body, await readBuilt(`${path.slice(1)}index.html`), path);
  }
});

test('serves robots.txt and sitemap.xml generated from pages.js with their content types', async () => {
  for (const [path, type] of [['/robots.txt', 'text/plain'], ['/sitemap.xml', 'application/xml']]) {
    const get = await exchange(path);
    const head = await exchange(path, 'HEAD');
    for (const response of [get, head]) {
      assert.equal(response.status, 200, path);
      assert.equal(response.type, `${type}; charset=utf-8`, path);
    }
    assert.equal(head.body.length, 0, path);
    const body = get.body.toString();
    if (path === '/robots.txt') {
      assert.equal(body.trim(), `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml`);
    } else {
      const locations = [...body.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url);
      assert.deepEqual(locations, [`${SITE_ORIGIN}/`, ...pages.map((page) => SITE_ORIGIN + page.path)]);
    }
  }
});

test('built CSS includes noscript utilities', async () => {
  const html = (await readBuilt('shape-then-style/index.html')).toString();
  const stylesheets = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\/(assets\/[^"]+\.css)"/g)];
  assert.ok(stylesheets.length, 'Shape Then Style references built stylesheets');

  const css = await Promise.all(stylesheets.map(([, file]) => readBuilt(file)));
  assert.ok(css.some((sheet) => /(?:^|})\s*\.mt-4\s*\{/.test(sheet.toString())), 'a linked stylesheet contains the .mt-4 rule');
});

test('redirects slashless toy directories to the trailing-slash URL and keeps the query', async () => {
  for (const method of ['GET', 'HEAD']) {
    for (const [path, location] of [
      ['/trebuchet', '/trebuchet/'],
      ['/shape-then-style?seed=abc', '/shape-then-style/?seed=abc'],
      ['/trebuchet?seed=%2f&seed=a?b', '/trebuchet/?seed=%2f&seed=a?b'],
    ]) {
      const response = await exchange(path, method);
      assert.equal(response.status, 301, path);
      assert.equal(response.headers.location, location);
      assert.equal(response.body.length, 0);
    }
  }
});

test('does not redirect directories without an index', async () => {
  const response = await exchange('/assets');
  assert.equal(response.status, 404);
  assert.equal(response.headers.location, undefined);
  assert.deepEqual(response.body, await readBuilt('404.html'));
});

test('never emits a protocol-relative Location', async () => {
  const response = await exchange('//trebuchet');
  assert.equal(response.status, 404);
  assert.equal(response.headers.location, undefined);
});

test('sets immutable caching for hashed assets and no-cache for HTML', async () => {
  const landing = (await readBuilt('index.html')).toString();
  const notFound = (await readBuilt('404.html')).toString();
  const script = landing.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  const stylesheet = notFound.match(/href="(\/assets\/[^"]+\.css)"/)?.[1];
  assert.ok(script, 'landing page references a built script');
  assert.ok(stylesheet, '404 page references a built stylesheet');

  for (const [path, type] of [[script, 'text/javascript'], [stylesheet, 'text/css']]) {
    const response = await exchange(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.type, `${type}; charset=utf-8`);
    assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.deepEqual(response.body, await readBuilt(path.slice(1)), path);
  }

  for (const path of ['/', '/trebuchet/', '/404.html', '/assets/missing.js']) {
    const response = await exchange(path);
    assert.equal(response.headers['cache-control'], 'no-cache', path);
  }
});

test('serves the built 404 page with HTTP 404 for missing pages and assets', async () => {
  const notFound = await readBuilt('404.html');
  assert.match(notFound.toString(), /That toy doesn't exist/);
  assert.notDeepEqual(notFound, await readBuilt('index.html'));

  for (const path of ['/no-such-toy', '/trebuchett', '/layers/missing.js']) {
    const response = await exchange(path);
    assert.equal(response.status, 404, path);
    assert.match(response.type, /^text\/html\b/);
    assert.deepEqual(response.body, notFound, path);
  }

  const head = await exchange('/no-such-toy', 'HEAD');
  assert.equal(head.status, 404);
  assert.equal(head.headers['cache-control'], 'no-cache');
  assert.equal(head.body.length, 0);
});

test('rejects path traversal and encoded traversal with 404', async () => {
  const notFound = await readBuilt('404.html');
  for (const path of [
    '/../package.json',
    '/%2e%2e/server.mjs',
    '/trebuchet/..%2f..%2fpackage.json',
    '/..%5cpackage.json',
    '/index.html%00.png',
  ]) {
    const response = await exchange(path);
    assert.equal(response.status, 404, path);
    assert.deepEqual(response.body, notFound, path);
  }
});

test('malformed and overlong paths return 404, not 500', async () => {
  const notFound = await readBuilt('404.html');
  for (const path of ['/%E0%A4%A', `/${'a'.repeat(300)}`]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await exchange(path, method);
      const label = `${method} ${path}`;
      assert.equal(response.status, 404, label);
      assert.equal(response.headers['cache-control'], 'no-cache', label);
      assert.equal(response.headers['content-length'], String(notFound.length), label);
      if (method === 'GET') {
        assert.deepEqual(response.body, notFound, label);
      } else {
        assert.equal(response.body.length, 0, label);
      }
    }
  }
});

test('dot segments that stay inside dist still resolve', async () => {
  const response = await exchange('/trebuchet/../index.html');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, await readBuilt('index.html'));
});

test('returns HTTP 405 for methods other than GET and HEAD', async () => {
  const response = await exchange('/trebuchet', 'POST');
  assert.equal(response.status, 405);
  assert.equal(response.headers.allow, 'GET, HEAD');
});

test('sends nosniff and referrer policy on every response', async () => {
  const cases = [
    ...htmlPaths.map((path) => ['GET', path, path === '/no-such-toy' ? 404 : 200]),
    ['HEAD', '/layers/', 200],
    ['GET', '/trebuchet', 301],
    ['POST', '/trebuchet', 405],
  ];
  for (const [method, path, status] of cases) {
    const response = await exchange(path, method);
    const label = `${method} ${path}`;
    assert.equal(response.status, status, label);
    assert.equal(response.headers['x-content-type-options'], 'nosniff', label);
    assert.equal(response.headers['referrer-policy'], 'strict-origin-when-cross-origin', label);
  }
});

test('HTML responses carry a same-origin CSP', async () => {
  for (const path of htmlPaths) {
    const { headers } = await exchange(path);
    const policy = headers['content-security-policy'];
    assert.ok(policy, path);
    const directives = new Map(policy.split(';').map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }));
    assert.deepEqual(directives.get('default-src'), ["'self'"], path);
    for (const name of ['style-src', 'img-src', 'connect-src']) {
      assert.deepEqual(directives.get(name) ?? directives.get('default-src'), ["'self'"], path);
    }
    assert.match(directives.get('script-src')?.join(' ') ?? '', /^'self' 'sha256-[A-Za-z0-9+/]{43}='$/, path);
    assert.deepEqual(directives.get('object-src'), ["'none'"], path);
    assert.deepEqual(directives.get('base-uri'), ["'self'"], path);
    assert.deepEqual(directives.get('frame-ancestors'), ["'self'"], path);
  }
});

test('CSP allows the legacy layers redirect by hash', async () => {
  const html = (await readBuilt('layers/index.html')).toString();
  const script = html.match(/<script>(.*?)<\/script>/s)?.[1];
  assert.ok(script, 'built layers page contains an inline script');
  const hash = createHash('sha256').update(script.replace(/\r\n?/g, '\n')).digest('base64');
  const { headers } = await exchange('/layers/');
  const scriptDirective = headers['content-security-policy'].split(/;\s*/)
    .find((directive) => directive.startsWith('script-src '));
  assert.ok(scriptDirective?.split(/\s+/).includes(`'sha256-${hash}'`));
});

test('serves an ETag and answers If-None-Match with 304', async () => {
  const landing = (await readBuilt('index.html')).toString();
  const script = landing.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(script, 'landing page references a built script');

  for (const path of ['/', '/trebuchet/', script, '/og.png']) {
    const initial = await exchange(path);
    assert.equal(initial.status, 200, path);
    const etag = `"${createHash('sha256').update(initial.body).digest('hex')}"`;
    assert.equal(initial.headers.etag, etag, path);

    const head = await exchange(path, 'HEAD');
    assert.equal(head.status, 200, path);
    assert.equal(head.headers.etag, etag, path);
    assert.equal(head.body.length, 0, path);

    for (const method of ['GET', 'HEAD']) {
      const response = await exchange(path, method, { 'If-None-Match': etag });
      assert.equal(response.status, 304, path);
      assert.equal(response.body.length, 0, path);
      assert.equal(response.headers['content-length'], undefined, path);
      for (const header of ['etag', 'cache-control', 'content-security-policy', 'x-content-type-options', 'referrer-policy']) {
        assert.equal(response.headers[header], initial.headers[header], `${method} ${path}: ${header}`);
      }
    }
  }
});

test('a stale If-None-Match returns 200 with the full body', async () => {
  const response = await exchange('/', 'GET', { 'If-None-Match': '"stale"' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, await readBuilt('index.html'));
});

test('If-None-Match accepts weak tags, lists, and the wildcard', async () => {
  const { headers } = await exchange('/og.png');
  for (const value of [`"stale,tag", W/${headers.etag}`, '*']) {
    const response = await exchange('/og.png', 'GET', { 'If-None-Match': value });
    assert.equal(response.status, 304);
    assert.equal(response.body.length, 0);
  }
});

test('public images carry a revalidating Cache-Control', async () => {
  for (const path of ['/og.png', '/screens/trebuchet.png', '/screens/shape-then-style.svg', '/favicon.svg']) {
    const response = await exchange(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers['cache-control'], 'public, max-age=3600, must-revalidate', path);
  }
});

test('redirects and missing files ignore If-None-Match and omit ETags', async () => {
  for (const [path, status] of [['/trebuchet', 301], ['/no-such-toy', 404]]) {
    const response = await exchange(path, 'GET', { 'If-None-Match': '*' });
    assert.equal(response.status, status, path);
    assert.equal(response.headers.etag, undefined, path);
  }
});

const gzipHeaders = { 'Accept-Encoding': 'gzip' };

test('content types have unique extensions and only text and SVG are compressible', () => {
  const extensions = contentTypeEntries.map(([extension]) => extension);
  assert.equal(new Set(extensions).size, extensions.length);

  const types = Object.fromEntries(contentTypeEntries);
  assert.equal(types['.ico'], 'image/vnd.microsoft.icon');
  assert.equal(types['.webp'], 'image/webp');
  assert.equal(types['.woff2'], 'font/woff2');
  assert.equal(types['.json'], 'application/json; charset=utf-8');
  assert.equal(types['.txt'], 'text/plain; charset=utf-8');
  assert.equal(types['.xml'], 'application/xml; charset=utf-8');
  assert.equal(types['.webmanifest'], 'application/manifest+json; charset=utf-8');

  const expected = Object.values(types).filter((type) => type.startsWith('text/'));
  expected.push(types['.json'], types['.xml'], types['.webmanifest'], 'image/svg+xml');
  assert.deepEqual(compressibleTypes, new Set(expected));
});

test('every built file is served with a known content type', async (t) => {
  const dist = resolve(import.meta.dirname, '../dist');
  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  assert.ok(files.length, 'expected files in dist');
  for (const file of files) {
    const filename = join(file.parentPath, file.name);
    const path = '/' + relative(dist, filename).split(sep).map(encodeURIComponent).join('/');
    const response = await exchange(path, 'GET', gzipHeaders);
    assert.equal(response.status, 200, path);
    assert.ok(response.type, path);
    assert.doesNotMatch(response.type, /^application\/octet-stream\b/i, path);
    const body = response.headers['content-encoding'] === 'gzip' ? gunzipSync(response.body) : response.body;
    assert.deepEqual(body, await readFile(filename), path);
  }
  t.diagnostic(`Checked ${files.length} files in dist`);
});

test('gzips HTML, JS, CSS and SVG when accepted', async () => {
  const landing = (await readBuilt('index.html')).toString();
  const notFound = (await readBuilt('404.html')).toString();
  const script = landing.match(/src="\/(assets\/[^"]+\.js)"/)?.[1];
  const stylesheet = notFound.match(/href="\/(assets\/[^"]+\.css)"/)?.[1];
  assert.ok(script, 'landing page references a built script');
  assert.ok(stylesheet, '404 page references a built stylesheet');

  for (const file of ['index.html', script, stylesheet, 'favicon.svg']) {
    const response = await exchange(`/${file}`, 'GET', { 'Accept-Encoding': 'br, GZip;q=0.5' });
    assert.equal(response.status, 200, file);
    assert.equal(response.headers['content-encoding'], 'gzip', file);
    assert.equal(response.headers.vary, 'Accept-Encoding', file);
    assert.equal(response.headers['content-length'], String(response.body.length), file);
    assert.deepEqual(gunzipSync(response.body), await readBuilt(file), file);
  }
});

test('never gzips PNG', async () => {
  const response = await exchange('/og.png', 'GET', gzipHeaders);
  assert.equal(response.status, 200);
  assert.equal(response.headers['content-encoding'], undefined);
  assert.equal(response.headers.vary, undefined);
  assert.deepEqual(response.body, await readBuilt('og.png'));
});

test('gzip;q=0 and no header return identity bytes with Vary', async () => {
  const original = await readBuilt('index.html');
  for (const encoding of [undefined, 'identity', 'gzip;q=0', '*;q=1, gzip;q=0', '']) {
    const headers = encoding === undefined ? {} : { 'Accept-Encoding': encoding };
    const response = await exchange('/', 'GET', headers);
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-encoding'], undefined);
    assert.equal(response.headers.vary, 'Accept-Encoding');
    assert.deepEqual(response.body, original);
  }
  const wildcard = await exchange('/', 'GET', { 'Accept-Encoding': 'br, *;q=0.5' });
  assert.equal(wildcard.headers['content-encoding'], 'gzip');
  assert.deepEqual(gunzipSync(wildcard.body), original);
});

test('gzip ETag differs and revalidates with 304', async () => {
  const identity = await exchange('/');
  const compressed = await exchange('/', 'GET', gzipHeaders);
  const gzipHash = createHash('sha256').update(compressed.body).digest('hex');
  assert.equal(compressed.headers.etag, `"${gzipHash}"`);
  assert.notEqual(compressed.headers.etag, identity.headers.etag);

  for (const [headers, selected, other] of [[gzipHeaders, compressed, identity], [{}, identity, compressed]]) {
    const matching = await exchange('/', 'GET', { ...headers, 'If-None-Match': selected.headers.etag });
    assert.equal(matching.status, 304);
    assert.equal(matching.body.length, 0);
    assert.equal(matching.headers['content-length'], undefined);
    for (const header of ['etag', 'cache-control', 'content-security-policy', 'x-content-type-options',
      'referrer-policy', 'vary']) {
      assert.equal(matching.headers[header], selected.headers[header], header);
    }

    const mismatched = await exchange('/', 'GET', { ...headers, 'If-None-Match': other.headers.etag });
    assert.equal(mismatched.status, 200);
    assert.equal(mismatched.headers.etag, selected.headers.etag);
    assert.deepEqual(mismatched.body, selected.body);
  }
});

test('HEAD mirrors GET headers for gzip', async () => {
  const get = await exchange('/', 'GET', gzipHeaders);
  const head = await exchange('/', 'HEAD', gzipHeaders);
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  const { date: getDate, ...getHeaders } = get.headers;
  const { date: headDate, ...headHeaders } = head.headers;
  assert.deepEqual(headHeaders, getHeaders);
});
