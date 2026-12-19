import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { ApiError } from '../http/errors.js';
import { json, type ApiRequest, type ApiResponse, type AuthUser } from '../http/types.js';

const SESSION_COOKIE = 'huddle_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_SALT_BYTES = 16;

interface Account {
  id: string;
  email: string;
  salt: string;
  passwordHash: string;
}

interface AccountFile {
  version: 1;
  accounts: Account[];
}

interface Session {
  userId: string;
  expiresAt: number;
}

export class LocalAuth {
  private readonly accounts = new Map<string, Account>();
  // Sessions stay process-local and expire after seven days; restarting the local API signs out users.
  private readonly sessions = new Map<string, Session>();
  private writeLock: Promise<void> = Promise.resolve();

  private constructor(
    private readonly dataDir: string,
    private readonly now: () => number,
    private readonly hosted: boolean,
  ) {}

  /** `hosted`: reachable from the internet over HTTPS, rather than only from this computer. */
  static async open(dataDir: string, now: () => number = Date.now, hosted = false): Promise<LocalAuth> {
    const auth = new LocalAuth(dataDir, now, hosted);
    await mkdir(dataDir, { recursive: true });
    try {
      const parsed = JSON.parse(await readFile(auth.accountsPath(), 'utf8')) as AccountFile;
      if (parsed.version !== 1 || !Array.isArray(parsed.accounts))
        throw new Error('Unsupported local account store format');
      for (const account of parsed.accounts) {
        if (
          typeof account.id !== 'string' ||
          typeof account.email !== 'string' ||
          typeof account.salt !== 'string' ||
          typeof account.passwordHash !== 'string'
        ) {
          throw new Error('Invalid local account store record');
        }
        auth.accounts.set(account.email, account);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await auth.persist();
    }
    return auth;
  }

  async handle(request: ApiRequest): Promise<ApiResponse> {
    try {
      if (!isAllowedLocalOrigin(request.headers.origin, request.headers.host)) {
        throw new ApiError(403, 'cross_origin', 'Cross-origin requests are not allowed');
      }

      if (request.method === 'GET' && request.path === '/api/auth/session') {
        return json(200, { user: this.userForCookie(request.headers.cookie) });
      }
      if (request.method === 'POST' && request.path === '/api/auth/register') return await this.register(request.body);
      if (request.method === 'POST' && request.path === '/api/auth/login') return await this.login(request.body);
      if (request.method === 'POST' && request.path === '/api/auth/logout') {
        this.sessions.delete(readCookie(request.headers.cookie, SESSION_COOKIE) ?? '');
        return json(200, { user: null }, { 'set-cookie': this.cookie('', 0) });
      }

      return json(404, { error: { code: 'not_found', message: 'No such endpoint' } });
    } catch (error) {
      if (error instanceof ApiError) {
        return json(error.status, { error: { code: error.code, message: error.message, details: error.details } });
      }
      console.error('Local authentication error', error);
      return json(500, { error: { code: 'internal', message: 'Something went wrong on our side' } });
    }
  }

  userForCookie(cookieHeader: string | undefined): AuthUser | null {
    const token = readCookie(cookieHeader, SESSION_COOKIE);
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= this.now()) {
      this.sessions.delete(token);
      return null;
    }
    const account = [...this.accounts.values()].find((item) => item.id === session.userId);
    if (!account) {
      this.sessions.delete(token);
      return null;
    }
    // Nobody checks these addresses, so on a public site they prove nothing.
    return { id: account.id, email: account.email, ...(this.hosted && { emailVerified: false }) };
  }

  static allowsOrigin(origin: string | undefined, requestHost: string | undefined): boolean {
    return isAllowedLocalOrigin(origin, requestHost);
  }

  private async register(body: unknown): Promise<ApiResponse> {
    const { email, password } = parseCredentials(body);
    const salt = randomBytes(SCRYPT_SALT_BYTES).toString('hex');
    const passwordHash = await derivePassword(password, salt);
    const account = await this.withWriteLock(async () => {
      if (this.accounts.has(email))
        throw new ApiError(409, 'email_in_use', 'An account with that email already exists');
      const created: Account = { id: randomUUID(), email, salt, passwordHash: passwordHash.toString('hex') };
      this.accounts.set(email, created);
      try {
        await this.persist();
      } catch (error) {
        this.accounts.delete(email);
        throw error;
      }
      return created;
    });
    return this.startSession(account);
  }

  private async login(body: unknown): Promise<ApiResponse> {
    const { email, password } = parseCredentials(body);
    const account = this.accounts.get(email);
    if (!account) throw new ApiError(401, 'invalid_credentials', 'Invalid email or password');
    const candidate = await derivePassword(password, account.salt);
    const expected = Buffer.from(account.passwordHash, 'hex');
    if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) {
      throw new ApiError(401, 'invalid_credentials', 'Invalid email or password');
    }
    return this.startSession(account);
  }

  private startSession(account: Account): ApiResponse {
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, { userId: account.id, expiresAt: this.now() + SESSION_TTL_MS });
    return json(200, { user: { id: account.id, email: account.email } }, { 'set-cookie': this.cookie(token, Math.floor(SESSION_TTL_MS / 1000)) });
  }

  private cookie(token: string, maxAge: number): string {
    return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${this.hosted ? '; Secure' : ''}`;
  }

  private async withWriteLock<T>(action: () => Promise<T>): Promise<T> {
    const previous = this.writeLock;
    let release!: () => void;
    this.writeLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await action();
    } finally {
      release();
    }
  }

  private async persist(): Promise<void> {
    const path = this.accountsPath();
    const temp = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    const data: AccountFile = { version: 1, accounts: [...this.accounts.values()] };
    try {
      await writeFile(temp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
      await rename(temp, path);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  private accountsPath(): string {
    return `${this.dataDir}/accounts.json`;
  }
}

function parseCredentials(body: unknown): { email: string; password: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new ApiError(400, 'bad_request', 'Email and password are required');
  const input = body as Record<string, unknown>;
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ApiError(400, 'bad_request', 'Enter a valid email address');
  if (password.length < 8 || password.length > 128)
    throw new ApiError(400, 'bad_request', 'Password must be 8 to 128 characters');
  return { email, password };
}

const SCRYPT_OPTIONS = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derivePassword(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, SCRYPT_KEY_BYTES, SCRYPT_OPTIONS, (error, result) => {
      if (error) reject(error);
      else resolve(result as Buffer);
    });
  });
}

function readCookie(cookieHeader: string | undefined, name: string): string | null {
  for (const part of cookieHeader?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=') || null;
  }
  return null;
}

function isAllowedLocalOrigin(origin: string | undefined, requestHost: string | undefined): boolean {
  if (!origin) return true; // non-browser local clients have no Origin header
  try {
    const parsed = new URL(origin);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (requestHost && parsed.host === requestHost) return true;
    if (parsed.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) return false;
    // Vite forwards the browser Origin but can replace Host with the local API address.
    if (parsed.port === '5174') return ['127.0.0.1:8797', 'localhost:8797', '[::1]:8797'].includes(requestHost ?? '');
    return parsed.port === '5173' || parsed.port === '4173';
  } catch {
    return false;
  }
}
