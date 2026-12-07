import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = resolve(import.meta.dirname, 'dist');
const assets = join(dist, 'assets') + sep;
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
const htmlType = contentTypes['.html'];

async function readAsset(target) {
  const queryStart = target.indexOf('?');
  const path = queryStart === -1 ? target : target.slice(0, queryStart);
  if (!path.startsWith('/') || path.startsWith('//')) return;

  let pathname;
  try {
    pathname = decodeURIComponent(path);
  } catch {
    return;
  }
  if (pathname.includes('\\') || pathname.includes('\0')) return;

  let file = resolve(dist, `.${pathname}`);
  if (file !== dist && !file.startsWith(dist + sep)) return;

  try {
    const info = await stat(file);
    let location;
    if (info.isDirectory()) {
      file = join(file, 'index.html');
      if (!path.endsWith('/')) location = `${path}/${target.slice(path.length)}`;
    } else if (!info.isFile() || pathname.endsWith('/')) {
      return;
    }
    return { file, body: await readFile(file), location };
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw error;
  }
}

export async function createStaticServer() {
  const validators = new Map();
  const notFound = await readFile(join(dist, '404.html'));
  const layers = await readFile(join(dist, 'layers/index.html'), 'utf8');
  // Match the browser's HTML line-ending normalization and preserve other whitespace.
  const redirectScript = layers.match(/<script>(.*?)<\/script>/s)?.[1];
  if (!redirectScript) throw new Error('Missing redirect script in dist/layers/index.html');
  const redirectHash = createHash('sha256').update(redirectScript.replace(/\r\n?/g, '\n')).digest('base64');
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${redirectHash}'`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'self'",
  ].join('; ');

  function send(response, status, type, body, file, ifNoneMatch) {
    const headers = {
      'Content-Type': type,
      'Content-Length': Buffer.byteLength(body),
    };
    if (type === htmlType) {
      headers['Cache-Control'] = 'no-cache';
      headers['Content-Security-Policy'] = csp;
    } else if (file?.startsWith(assets)) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    } else if (file) {
      headers['Cache-Control'] = 'public, max-age=3600, must-revalidate';
    }
    if (file) {
      let validator = validators.get(file);
      if (!validator?.body.equals(body)) {
        const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
        validator = { body, etag };
        validators.set(file, validator);
      }
      headers.ETag = validator.etag;
      const tags = ifNoneMatch?.match(/(?:W\/)?"[^"]*"/g);
      if (ifNoneMatch?.trim() === '*' || tags?.some((tag) => tag.replace(/^W\//, '') === validator.etag)) {
        delete headers['Content-Length'];
        response.writeHead(304, headers).end();
        return;
      }
    }
    response.writeHead(status, headers).end(body);
  }

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    try {
      const asset = await readAsset(request.url);
      if (asset?.location) {
        response.writeHead(301, { Location: asset.location, 'Content-Length': 0 }).end();
      } else if (asset) {
        const type = contentTypes[extname(asset.file)] ?? 'application/octet-stream';
        send(response, 200, type, asset.body, asset.file, request.headers['if-none-match']);
      } else {
        send(response, 404, htmlType, notFound);
      }
    } catch {
      send(response, 500, 'text/plain; charset=utf-8', 'Internal Server Error');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await createStaticServer();
  server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
}
