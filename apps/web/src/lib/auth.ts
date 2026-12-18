/**
 * Organizer sign-in with Amazon Cognito (hosted UI, authorization code + PKCE),
 * no SDK needed. In local development (authMode "dev") everyone is the dev organizer.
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
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function cognito(config: ClientConfig) {
  if (!config.cognito) throw new Error('Cognito is not configured');
  return config.cognito;
}

export async function signIn(returnTo = '/app'): Promise<void> {
  const config = await loadConfig();
  if (config.authMode === 'dev') {
    window.location.assign(returnTo);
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
  window.location.assign(`https://${domain}/oauth2/authorize?${params}`);
}

/** Handles /auth/callback. Returns where to go next. */
export async function completeSignIn(search: string): Promise<string> {
  const config = await loadConfig();
  const { domain, clientId } = cognito(config);
  const params = new URLSearchParams(search);
  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) ?? sessionStorage.getItem(LEGACY_PKCE_KEY) ?? 'null') as { verifier: string; state: string; returnTo: string } | null;
  sessionStorage.removeItem(PKCE_KEY);
  sessionStorage.removeItem(LEGACY_PKCE_KEY);
  if (!saved || params.get('state') !== saved.state || !params.get('code')) throw new Error('Sign-in expired. Please try again.');
  const tokens = await tokenRequest(domain, {
    grant_type: 'authorization_code',
    client_id: clientId,
    code: params.get('code')!,
    redirect_uri: redirectUri(),
    code_verifier: saved.verifier,
  });
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return saved.returnTo;
}

async function tokenRequest(domain: string, body: Record<string, string>, refreshToken: string | null = null): Promise<Tokens> {
  const res = await fetch(`https://${domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error('Could not sign in');
  const data = (await res.json()) as { id_token: string; refresh_token?: string; expires_in: number };
  return { idToken: data.id_token, refreshToken: data.refresh_token ?? refreshToken, expiresAt: Date.now() + data.expires_in * 1000 };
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
    const fresh = await tokenRequest(domain, { grant_type: 'refresh_token', client_id: clientId, refresh_token: tokens.refreshToken }, tokens.refreshToken);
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
  return config.authMode === 'dev' || (await getIdToken()) !== null;
}

export function currentEmail(): string | null {
  const tokens = readTokens();
  if (!tokens) return null;
  try {
    const payload = JSON.parse(atob(tokens.idToken.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(TOKENS_KEY);
  localStorage.removeItem(LEGACY_TOKENS_KEY);
  const config = await loadConfig();
  if (config.authMode === 'dev' || !config.cognito) {
    window.location.assign('/');
    return;
  }
  const params = new URLSearchParams({ client_id: config.cognito.clientId, logout_uri: `${window.location.origin}/` });
  window.location.assign(`https://${config.cognito.domain}/logout?${params}`);
}
