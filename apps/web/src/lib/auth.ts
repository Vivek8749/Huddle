/**
 * Organizer sign-in on our own page. Deployed on AWS it uses Amazon Cognito
 * (see ./cognito); local development uses same-origin cookie sessions.
 */
import { loadConfig } from './config';
import {
  AuthError,
  confirmNewPassword,
  confirmSignUp,
  passwordSignIn,
  refreshSession,
  resendConfirmationCode,
  revokeSession,
  sendResetCode,
  signUp,
  type Tokens,
} from './cognito';

const TOKENS_KEY = 'huddle.tokens';
const LEGACY_TOKENS_KEY = 'oncue.tokens';
type DevUser = { id: string; email: string };
let devUser: DevUser | null = null;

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

function clearTokens(): void {
  localStorage.removeItem(TOKENS_KEY);
  localStorage.removeItem(LEGACY_TOKENS_KEY);
}

const usesCookies = async () => (await loadConfig()).authMode === 'dev';

export type AuthMode = 'login' | 'register';

/** Opens sign-in, or account creation for people who are starting out. */
export async function signIn(returnTo = '/app', mode: AuthMode = 'login'): Promise<void> {
  const target = safeReturnTo(returnTo);
  if (await isSignedIn()) window.location.assign(target);
  else
    window.location.assign(
      `/auth/login?${new URLSearchParams({ ...(mode === 'register' && { mode }), returnTo: target })}`,
    );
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

/** Creates an account. `confirm` means a code was emailed and confirmEmail() comes next. */
export async function register(email: string, password: string): Promise<'done' | 'confirm'> {
  if (await usesCookies()) {
    await devAuth('register', email, password);
    return 'done';
  }
  if (!(await signUp(email, password))) return 'confirm';
  await login(email, password);
  return 'done';
}

/** Signs in. `confirm` means the account still needs its emailed code; a new one is on its way. */
export async function login(email: string, password: string): Promise<'done' | 'confirm'> {
  if (await usesCookies()) {
    await devAuth('login', email, password);
    return 'done';
  }
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(await passwordSignIn(email, password)));
    return 'done';
  } catch (err) {
    if (!(err instanceof AuthError) || err.code !== 'UserNotConfirmedException') throw err;
    await resendConfirmationCode(email);
    return 'confirm';
  }
}

export async function confirmEmail(email: string, code: string, password: string): Promise<void> {
  await confirmSignUp(email, code).catch((err: unknown) => {
    // Cognito says this when the account is already confirmed, so signing in decides.
    if (!(err instanceof AuthError) || err.code !== 'NotAuthorizedException') throw err;
  });
  await login(email, password);
}

export async function resetPassword(email: string, code: string, password: string): Promise<void> {
  await confirmNewPassword(email, code, password);
  await login(email, password);
}

export { resendConfirmationCode, sendResetCode };

export function requestedMode(): AuthMode {
  return new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login';
}

export function requestedReturnTo(): string {
  return safeReturnTo(new URLSearchParams(window.location.search).get('returnTo'));
}

/** ID token for API calls, refreshed when close to expiry. Null when signed out or in dev mode. */
export async function getIdToken(): Promise<string | null> {
  if (await usesCookies()) return null;
  const tokens = readTokens();
  if (!tokens) return null;
  if (tokens.expiresAt - Date.now() > 60_000) return tokens.idToken;
  if (!tokens.refreshToken) {
    clearTokens();
    return null;
  }
  try {
    const fresh = await refreshSession(tokens.refreshToken);
    localStorage.setItem(TOKENS_KEY, JSON.stringify(fresh));
    return fresh.idToken;
  } catch (err) {
    // Only a refusal ends the session; a dropped connection can be tried again.
    if (err instanceof AuthError && err.code === 'NotAuthorizedException') clearTokens();
    return null;
  }
}

export async function isSignedIn(): Promise<boolean> {
  return (await usesCookies()) ? (await devSession()) !== null : (await getIdToken()) !== null;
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
  const refreshToken = readTokens()?.refreshToken;
  clearTokens();
  if (await usesCookies()) {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
    devUser = null;
  } else if (refreshToken) {
    await revokeSession(refreshToken).catch(() => undefined);
  }
  window.location.assign('/');
}
