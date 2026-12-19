/**
 * Organizer sign-in with Amazon Cognito (hosted UI, authorization code + PKCE),
 * no SDK needed. Local development uses same-origin cookie sessions.
 */
import type { ClientConfig } from '@huddle/contracts';
import { loadConfig } from './config';

interface Tokens {
  idToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

const TOKENS_KEY = 'huddle.tokens';
const PKCE_KEY = 'huddle.pkce';
const LEGACY_TOKENS_KEY = 'oncue.tokens';
const LEGACY_PKCE_KEY = 'oncue.pkce';
type DevUser = { id: string; email: string };
let devUser: DevUser | null = null;
let callbackFlight: Promise<string> | null = null;

const redirectUri = () => `${window.location.origin}/auth/callback`;

function readTokens(): Tokens | null {
  try {
    const current = localStorage.getItem(TOKENS_KEY);
    const legacy = current ? null : localStorage.getItem(LEGACY_TOKENS_KEY);
    const stored = current ?? legacy;
    if (legacy) localStorage.setItem(TOKENS_KEY, legacy);
    localStorage.removeItem(LEGACY_TOKENS_KEY);
    return JSON.parse(stored ?? 'null') as Tokens | null;
  } catch {
    return null;
  }
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...arr))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function cognito(config: ClientConfig) {
  if (!config.cognito) throw new Error('Cognito is not configured');
  return config.cognito;
}

export type AuthMode = 'login' | 'register';

/** Opens sign-in, or account creation for people who are starting out. */
export async function signIn(returnTo = '/app', mode: AuthMode = 'login'): Promise<void> {
  const config = await loadConfig();
  if (config.authMode === 'dev') {
    const target = safeReturnTo(returnTo);
    if (await isSignedIn()) window.location.assign(target);
    else window.location.assign(`/auth/login?${new URLSearchParams({ ...(mode === 'register' && { mode }), returnTo: target })}`);
    return;
  }
  if (mode === 'register' && (await isSignedIn())) {
    window.location.assign(safeReturnTo(returnTo));
    return;
  }
  const { domain, clientId } = cognito(config);
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, returnTo }));
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri(),
    scope: 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  });
  // Cognito's sign-up page takes the same parameters as its authorize endpoint.
  window.location.assign(`https://${domain}/${mode === 'register' ? 'signup' : 'oauth2/authorize'}?${params}`);
}

/** Handles /auth/callback. Returns where to go next. */
export async function completeSignIn(search: string): Promise<string> {
  if (callbackFlight) return callbackFlight;
  callbackFlight = completeCognitoSignIn(search).finally(() => {
    callbackFlight = null;
  });
  return callbackFlight;
}

async function completeCognitoSignIn(search: string): Promise<string> {
  const config = await loadConfig();
  const { domain, clientId } = cognito(config);
  const params = new URLSearchParams(search);
  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? sessionStorage.getItem(LEGACY_PKCE_KEY) ?? 'null') as {
    verifier: string;
    state: string;
    returnTo: string;
  } | null;
  sessionStorage.removeItem(PKCE_KEY);
  sessionStorage.removeItem(LEGACY_PKCE_KEY);
  if (!saved || params.get('state') !== saved.state || !params.get('code'))
    throw new Error('Sign-in expired. Please try again.');
  const tokens = await tokenRequest(domain, {
    grant_type: 'authorization_code',
    client_id: clientId,
    code: params.get('code')!,
    redirect_uri: redirectUri(),
    code_verifier: saved.verifier,
  });
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return safeReturnTo(saved.returnTo);
}

function safeReturnTo(path: string | null | undefined): string {
  if (!path) return '/app';
  try {
    const target = new URL(path, window.location.origin);
    if (target.origin !== window.location.origin || !/^\/app(?:\/|$)/.test(target.pathname)) return '/app';
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/app';
  }
}

async function devSession(): Promise<DevUser | null> {
  try {
    const res = await fetch('/api/auth/session', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const data = (await res.json()) as { user: DevUser | null };
    devUser = data.user;
    return devUser;
  } catch {
    return null;
  }
}

async function devAuth(path: string, email?: string, password?: string): Promise<DevUser> {
  const res = await fetch(`/api/auth/${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: DevUser;
    message?: string;
    error?: { message?: string };
  };
  if (!res.ok || !data.user)
    throw new Error(data.error?.message ?? data.message ?? 'Could not sign in. Please try again.');
  devUser = data.user;
  return devUser;
}

export async function register(email: string, password: string): Promise<DevUser> {
  if ((await loadConfig()).authMode !== 'dev') throw new Error('Account creation is not available here.');
  return devAuth('register', email, password);
}

export async function login(email: string, password: string): Promise<DevUser> {
  if ((await loadConfig()).authMode !== 'dev') throw new Error('Use the secure sign-in button to continue.');
  return devAuth('login', email, password);
}

export function requestedMode(): AuthMode {
  return new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login';
}

export function requestedReturnTo(): string {
  return safeReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
}

async function tokenRequest(
  domain: string,
  body: Record<string, string>,
  refreshToken: string | null = null,
): Promise<Tokens> {
  const res = await fetch(`https://${domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error('Could not sign in');
  const data = (await res.json()) as { id_token: string; refresh_token?: string; expires_in: number };
  return {
    idToken: data.id_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

/** ID token for API calls, refreshed when close to expiry. Null when signed out or in dev mode. */
export async function getIdToken(): Promise<string | null> {
  const config = await loadConfig();
  if (config.authMode === 'dev') return null;
  const tokens = readTokens();
  if (!tokens) return null;
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.idToken;
  if (!tokens.refreshToken) {
    localStorage.removeItem(TOKENS_KEY);
    localStorage.removeItem(LEGACY_TOKENS_KEY);
    return null;
  }
  try {
    const { domain, clientId } = cognito(config);
    const fresh = await tokenRequest(
      domain,
      { grant_type: 'refresh_token', client_id: clientId, refresh_token: tokens.refreshToken },
      tokens.refreshToken,
    );
    localStorage.setItem(TOKENS_KEY, JSON.stringify(fresh));
    return fresh.idToken;
  } catch {
    localStorage.removeItem(TOKENS_KEY);
    localStorage.removeItem(LEGACY_TOKENS_KEY);
    return null;
  }
}

export async function isSignedIn(): Promise<boolean> {
  const config = await loadConfig();
  return config.authMode === 'dev' ? (await devSession()) !== null : (await getIdToken()) !== null;
}

export function currentEmail(): string | null {
  if (devUser) return devUser.email;
  const tokens = readTokens();
  if (!tokens) return null;
  try {
    const payload = JSON.parse(atob(tokens.idToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
      email?: string;
    };
    return payload.email ?? null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(TOKENS_KEY);
  localStorage.removeItem(LEGACY_TOKENS_KEY);
  const config = await loadConfig();
  if (config.authMode === 'dev') {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
    devUser = null;
    window.location.assign('/');
    return;
  }
  if (!config.cognito) {
    window.location.assign('/');
    return;
  }
  const params = new URLSearchParams({ client_id: config.cognito.clientId, logout_uri: `${window.location.origin}/` });
  window.location.assign(`https://${config.cognito.domain}/logout?${params}`);
}
