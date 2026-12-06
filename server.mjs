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

function send(response, status, type, body, file) {
  const headers = {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
  };
  if (type === htmlType) {
    headers['Cache-Control'] = 'no-cache';
  } else if (file?.startsWith(assets)) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  }
  response.writeHead(status, headers).end(body);
}

export async function createStaticServer() {
  const notFound = await readFile(join(dist, '404.html'));
  return createServer(async (request, response) => {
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
        send(response, 200, type, asset.body, asset.file);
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
