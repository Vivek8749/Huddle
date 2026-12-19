/**
 * Local development server: the same router as the Lambda, on plain Node HTTP.
 * Data goes to .data/db.json, emails to .data/outbox/, and notifications run in-process.
 *
 *   npm run dev -w services/api        (the web app proxies /api to this port)
 *
 * With WEB_DIR set it also serves the built web app, so one container can host everything (see Dockerfile).
 */
import { createReadStream } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { buildRouter } from '../app.js';
import { buildServices } from '../container.js';
import { fromNode, toNode } from '../http/adapters.js';
import { LocalStorage } from '../integrations/storage.js';
import { json } from '../http/types.js';
import { LocalAuth } from './auth.js';

const port = Number(process.env.PORT ?? 8787);
const dataDir = resolve(process.env.DATA_DIR ?? '.data');
const services = buildServices();
const router = buildRouter(services);
const { config } = services.deps;
const localAuth = await LocalAuth.open(dataDir, Date.now, config.webDir !== null);
/** Larger than any upload the app allows; anything above it would only fill the memory. */
const MAX_BODY_BYTES = 110 * 1024 * 1024;
/** JSON bodies are far smaller than media. */
const MAX_JSON_BYTES = 2 * 1024 * 1024;

if (config.auth.mode !== 'dev') {
  throw new Error('The local server only supports AUTH_MODE=dev; Cognito auth runs behind API Gateway.');
}
createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = (req.method ?? 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !LocalAuth.allowsOrigin(req.headers.origin, req.headers.host)) {
      toNode(json(403, { error: { code: 'cross_origin', message: 'Cross-origin requests are not allowed' } }), res);
      return;
    }

    const upload = url.pathname === '/api/dev-uploads';
    if (!limitBody(req, upload ? MAX_BODY_BYTES : MAX_JSON_BYTES)) {
      toNode(json(413, { error: { code: 'too_large', message: 'That is too large to send' } }), res);
      return;
    }

    const storage = services.deps.storage;
    if (storage instanceof LocalStorage) {
      // Stand-ins for S3: presigned uploads and CloudFront's /media/* path.
      if (req.method === 'PUT' && url.pathname === '/api/dev-uploads')
        return void (await acceptUpload(storage, url, req, res));
      if (req.method === 'GET' && url.pathname.startsWith('/media/'))
        return void (await serveMedia(storage, url.pathname.slice(1), req, res));
    }
    if (config.webDir && !url.pathname.startsWith('/api/') && ['GET', 'HEAD'].includes(method)) return void (await serveWeb(config.webDir, url.pathname, res));
    const request = await fromNode(req, localAuth.userForCookie(req.headers.cookie));
    if (url.pathname.startsWith('/api/auth/')) {
      toNode(await localAuth.handle(request), res);
      return;
    }
    const started = Date.now();
    const response = await router.handle(request);
    toNode(response, res);
    console.log(`${request.method} ${request.path} → ${response.status} (${Date.now() - started} ms)`);
  } catch (err) {
    console.error(err);
    res.writeHead(500).end();
  }
}).listen(port, () => {
  console.log(`Huddle API on http://localhost:${port}`);
  console.log(`  data: ${config.table.kind === 'file' ? config.table.path : config.table.name}`);
  console.log(`  ai:   ${config.ai.kind === 'http' ? config.ai.url : config.ai.functionName}`);
  console.log(`  mail: ${config.mail.kind === 'outbox' ? config.mail.dir : 'Amazon SES'}`);
});

/** Refuses bodies over the limit, and cuts off those that lie about their length. */
function limitBody(req: IncomingMessage, limit: number): boolean {
  if (Number(req.headers['content-length'] ?? 0) > limit) return false;
  let seen = 0;
  const { push } = req;
  req.push = (chunk: Buffer | null, encoding?: BufferEncoding) => {
    seen += chunk?.length ?? 0;
    if (seen > limit) req.destroy(new Error('Request body too large'));
    return push.call(req, chunk, encoding);
  };
  return true;
}

const WEB_TYPES: Record<string, string> = {
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  mjs: 'text/javascript; charset=utf-8',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

/** The built web app. Paths that aren't files are its own routes, as CloudFront handles them in AWS. */
async function serveWeb(root: string, pathname: string, res: ServerResponse): Promise<void> {
  let path = resolve(root, `.${safeDecode(pathname)}`);
  const inside = path.startsWith(root + sep);
  if (!inside || !(await stat(path).catch(() => null))?.isFile()) {
    if (pathname.startsWith('/assets/')) return void res.writeHead(404).end();
    path = resolve(root, 'index.html');
  }
  res.writeHead(200, {
    'content-type': WEB_TYPES[extname(path).slice(1)] ?? 'application/octet-stream',
    'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
  });
  createReadStream(path).pipe(res);
}

function safeDecode(pathname: string): string {
  try {
    return decodeURIComponent(pathname).replaceAll('\0', '');
  } catch {
    return '/';
  }
}

async function acceptUpload(storage: LocalStorage, url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const ok = await storage.acceptUpload(url.searchParams, req.headers['content-type'] ?? '', Buffer.concat(chunks));
  res.writeHead(ok ? 200 : 403).end();
}

/** Serves stored media with Range support, which browsers need to play and seek videos. */
async function serveMedia(
  storage: LocalStorage,
  key: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  let path: string;
  let size: number;
  try {
    path = storage.path(decodeURIComponent(key));
    size = (await stat(path)).size;
  } catch {
    return void res.writeHead(404).end();
  }
  const type = (await storage.head(decodeURIComponent(key)))?.contentType || 'application/octet-stream';
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=3600' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    res.writeHead(206, {
      ...headers,
      'content-range': `bytes ${start}-${end}/${size}`,
      'content-length': end - start + 1,
    });
    createReadStream(path, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': size });
  createReadStream(path).pipe(res);
}
