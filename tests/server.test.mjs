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

test('serves built JavaScript and 404 page stylesheets', async () => {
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
    assert.deepEqual(response.body, await readBuilt(path.slice(1)), path);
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
  assert.equal(head.body.length, 0);
});
