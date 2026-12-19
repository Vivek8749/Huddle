import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalAuth } from '../src/local/auth.js';
import type { ApiRequest, ApiResponse } from '../src/http/types.js';

const stores: string[] = [];

async function makeAuth(now?: () => number, hosted?: boolean) {
  const dataDir = await mkdtemp(join(tmpdir(), 'huddle-local-auth-'));
  stores.push(dataDir);
  return { dataDir, auth: await LocalAuth.open(dataDir, now, hosted) };
}

function request(method: string, path: string, body?: unknown, cookie?: string, origin?: string): ApiRequest {
  return {
    method,
    path,
    params: {},
    query: {},
    headers: { host: 'localhost:8787', ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}) },
    body,
    user: null,
  };
}

function jsonBody(response: ApiResponse): Record<string, any> {
  if (!('json' in response)) throw new Error('Expected JSON response');
  return response.json as Record<string, any>;
}

function cookieFrom(response: ApiResponse): string {
  const setCookie = response.headers?.['set-cookie'];
  if (!setCookie) throw new Error('Expected session cookie');
  return setCookie.split(';', 1)[0]!;
}

afterEach(async () => {
  await Promise.all(stores.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('local account auth', () => {
  it('has no shared default organizer and registers an isolated account', async () => {
    const { auth } = await makeAuth();
    expect(auth.userForCookie(undefined)).toBeNull();
    const empty = await auth.handle(request('GET', '/api/auth/session'));
    expect(jsonBody(empty)).toEqual({ user: null });

    const registered = await auth.handle(
      request('POST', '/api/auth/register', { email: 'Person@Example.com', password: 'a-long-test-password' }),
    );
    expect(registered.status).toBe(200);
    const user = jsonBody(registered).user as { id: string; email: string };
    expect(user.id).not.toBe('dev-organizer');
    expect(user.email).toBe('person@example.com');
    expect(registered.headers?.['set-cookie']).toMatch(/HttpOnly/);
    expect(registered.headers?.['set-cookie']).toMatch(/SameSite=Lax/);
    expect(registered.headers?.['set-cookie']).not.toMatch(/Domain=/);
    expect(auth.userForCookie(cookieFrom(registered))).toEqual(user);

    const duplicate = await auth.handle(
      request('POST', '/api/auth/register', { email: 'person@example.com', password: 'a-long-test-password' }),
    );
    expect(duplicate.status).toBe(409);
    expect(jsonBody(duplicate).error.code).toBe('email_in_use');
  });

  it('persists accounts, verifies passwords, and does not persist sessions across process restarts', async () => {
    const { auth, dataDir } = await makeAuth();
    const registered = await auth.handle(
      request('POST', '/api/auth/register', { email: 'persist@example.com', password: 'safe-pass-123' }),
    );
    const originalUser = jsonBody(registered).user;
    const oldCookie = cookieFrom(registered);

    const restarted = await LocalAuth.open(dataDir);
    expect(restarted.userForCookie(oldCookie)).toBeNull();
    const rejected = await restarted.handle(
      request('POST', '/api/auth/login', { email: 'persist@example.com', password: 'wrong-pass-123' }),
    );
    expect(rejected.status).toBe(401);
    expect(jsonBody(rejected).error.code).toBe('invalid_credentials');

    const loggedIn = await restarted.handle(
      request('POST', '/api/auth/login', { email: 'PERSIST@example.com', password: 'safe-pass-123' }),
    );
    expect(loggedIn.status).toBe(200);
    expect(jsonBody(loggedIn).user).toEqual(originalUser);
  });

  it('invalidates a session on logout and expires it after the configured lifetime', async () => {
    let now = 1_000_000;
    const { auth } = await makeAuth(() => now);
    const registered = await auth.handle(
      request('POST', '/api/auth/register', { email: 'session@example.com', password: 'safe-pass-123' }),
    );
    const cookie = cookieFrom(registered);

    const logout = await auth.handle(request('POST', '/api/auth/logout', {}, cookie));
    expect(logout.status).toBe(200);
    expect(jsonBody(logout)).toEqual({ user: null });
    expect(logout.headers?.['set-cookie']).toMatch(/Max-Age=0/);
    expect(auth.userForCookie(cookie)).toBeNull();

    const second = await auth.handle(
      request('POST', '/api/auth/login', { email: 'session@example.com', password: 'safe-pass-123' }),
    );
    const secondCookie = cookieFrom(second);
    now += 7 * 24 * 60 * 60 * 1000;
    expect(auth.userForCookie(secondCookie)).toBeNull();
  });

  it('rejects cross-origin writes and accepts same-origin Vite and preview requests', async () => {
    const { auth } = await makeAuth();
    const blocked = await auth.handle(
      request(
        'POST',
        '/api/auth/register',
        { email: 'blocked@example.com', password: 'safe-pass-123' },
        undefined,
        'https://evil.example',
      ),
    );
    expect(blocked.status).toBe(403);
    expect(jsonBody(blocked).error.code).toBe('cross_origin');
    expect(LocalAuth.allowsOrigin('http://localhost:5173', 'localhost:8787')).toBe(true);
    expect(LocalAuth.allowsOrigin('http://localhost:4173', 'localhost:8787')).toBe(true);
    expect(LocalAuth.allowsOrigin('https://huddle-123.devtunnels.ms', 'huddle-123.devtunnels.ms')).toBe(true);
    expect(LocalAuth.allowsOrigin('https://evil.example', 'localhost:8787')).toBe(false);
  });

  it('accepts Qwen browser requests through its Vite proxy only on the matching API', async () => {
    const { auth } = await makeAuth();
    const host = '127.0.0.1:8797';
    for (const origin of ['http://127.0.0.1:5174', 'http://localhost:5174', 'http://[::1]:5174']) {
      const req = request('POST', '/api/auth/logout', {}, undefined, origin);
      req.headers.host = host;
      expect(LocalAuth.allowsOrigin(origin, host)).toBe(true);
      expect((await auth.handle(req)).status).toBe(200);
      expect(LocalAuth.allowsOrigin(origin, '127.0.0.1:8787')).toBe(false);
    }
    expect(LocalAuth.allowsOrigin('http://example.com:5174', host)).toBe(false);
    expect(LocalAuth.allowsOrigin('http://localhost:5175', host)).toBe(false);
  });

  it('enforces the password length bounds', async () => {
    const { auth } = await makeAuth();
    const tooShort = await auth.handle(
      request('POST', '/api/auth/register', { email: 'short@example.com', password: '1234567' }),
    );
    const tooLong = await auth.handle(
      request('POST', '/api/auth/register', { email: 'long@example.com', password: 'a'.repeat(129) }),
    );
    expect(tooShort.status).toBe(400);
    expect(tooLong.status).toBe(400);
  });

  it('marks addresses unconfirmed and cookies secure on a public site', async () => {
    const { auth } = await makeAuth(undefined, true);
    const response = await auth.handle(request('POST', '/api/auth/register', { email: 'asha@example.test', password: 'long enough' }));
    expect(response.headers?.['set-cookie']).toContain('; Secure');
    expect(auth.userForCookie(cookieFrom(response))).toMatchObject({ email: 'asha@example.test', emailVerified: false });
  });
});
