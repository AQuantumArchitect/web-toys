import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { Duplex, PassThrough } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import test from 'node:test';
import { createStaticServer } from '../server.mjs';

const server = await createStaticServer();
const readBuilt = (file) => readFile(new URL(`../dist/${file}`, import.meta.url));

async function exchange(path, method = 'GET') {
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
      headers: { Connection: 'close' },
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

test('returns HTTP 405 for methods other than GET and HEAD', async () => {
  const response = await exchange('/trebuchet', 'POST');
  assert.equal(response.status, 405);
  assert.equal(response.headers.allow, 'GET, HEAD');
});
