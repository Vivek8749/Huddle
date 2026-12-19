/** Convert API Gateway (HTTP API v2) events and Node HTTP requests to ApiRequest, and back. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type { ApiRequest, ApiResponse, AuthUser } from './types.js';

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

// ── AWS Lambda ──────────────────────────────────────────────────────────────

export function fromApiGateway(event: APIGatewayProxyEventV2WithJWTAuthorizer): ApiRequest {
  const rawBody = event.body
    ? event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    : undefined;
  // Claims are present only on routes protected by the Cognito JWT authorizer.
  const claims = event.requestContext.authorizer?.jwt?.claims;
  const user: AuthUser | null = claims?.sub
    ? { id: String(claims.sub), email: claims.email ? String(claims.email) : null, emailVerified: String(claims.email_verified) === 'true' }
    : null;
  return {
    method: event.requestContext.http.method.toUpperCase(),
    path: event.rawPath,
    params: {},
    query: Object.fromEntries(Object.entries(event.queryStringParameters ?? {}).map(([k, v]) => [k, v ?? ''])),
    headers: lowerKeys(event.headers ?? {}),
    body: parseJson(rawBody),
    user,
  };
}

export function toApiGateway(res: ApiResponse): APIGatewayProxyStructuredResultV2 {
  const headers = { ...SECURITY_HEADERS, 'cache-control': 'no-store', ...res.headers };
  if ('binary' in res) {
    return { statusCode: res.status, headers: { ...headers, 'content-type': res.contentType }, body: res.binary.toString('base64'), isBase64Encoded: true };
  }
  if ('text' in res) {
    return { statusCode: res.status, headers: { ...headers, 'content-type': res.contentType }, body: res.text };
  }
  return { statusCode: res.status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(res.json) };
}

// ── Node HTTP (local development) ──────────────────────────────────────────

export async function fromNode(req: IncomingMessage, devUser: AuthUser | null): Promise<ApiRequest> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return {
    method: (req.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    params: {},
    query: Object.fromEntries(url.searchParams),
    headers: lowerKeys(req.headers as Record<string, string>),
    body: parseJson(chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined),
    user: devUser,
  };
}

export function toNode(res: ApiResponse, out: ServerResponse): void {
  const headers: Record<string, string> = { ...SECURITY_HEADERS, 'cache-control': 'no-store', ...res.headers };
  if ('binary' in res) {
    out.writeHead(res.status, { ...headers, 'content-type': res.contentType }).end(res.binary);
  } else if ('text' in res) {
    out.writeHead(res.status, { ...headers, 'content-type': res.contentType }).end(res.text);
  } else {
    out.writeHead(res.status, { ...headers, 'content-type': 'application/json' }).end(JSON.stringify(res.json));
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

function lowerKeys(headers: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
  return out;
}

function parseJson(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return raw; // schema validation will reject it with a clear message
  }
}
