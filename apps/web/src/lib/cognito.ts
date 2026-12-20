/**
 * The few Amazon Cognito calls our own sign-in page needs, made straight from the
 * browser. Passwords go to AWS over HTTPS and never pass through the Huddle API.
 */
import { loadConfig } from './config';

export interface Tokens {
  idToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

/** A refusal from Cognito, worded for the person signing in. `code` is Cognito's own name for it. */
export class AuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

const MESSAGES: Record<string, string> = {
  NotAuthorizedException: 'That email and password don’t match.',
  UserNotFoundException: 'That email and password don’t match.',
  UserNotConfirmedException: 'Confirm your email address to finish creating your account.',
  UsernameExistsException: 'That email already has an account. Sign in instead.',
  CodeMismatchException: 'That code isn’t right. Check the email and try again.',
  ExpiredCodeException: 'That code has expired. Send a new one.',
  InvalidPasswordException: 'Use at least 8 characters, with a lowercase letter and a number.',
  LimitExceededException: 'Too many tries. Wait a few minutes and try again.',
  TooManyRequestsException: 'Too many tries. Wait a few minutes and try again.',
  TooManyFailedAttemptsException: 'Too many tries. Wait a few minutes and try again.',
  CodeDeliveryFailureException: 'We couldn’t send the email. Check the address and try again.',
};

async function call<T>(action: string, body: Record<string, unknown>): Promise<T> {
  const { cognito } = await loadConfig();
  if (!cognito) throw new Error('Sign-in is not set up here.');
  const res = await fetch(`https://cognito-idp.${cognito.region}.amazonaws.com/`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': `AWSCognitoIdentityProviderService.${action}`,
    },
    body: JSON.stringify({ ClientId: cognito.clientId, ...body }),
  }).catch(() => {
    throw new Error('Could not reach sign-in. Check your connection and try again.');
  });
  const data = (await res.json().catch(() => ({}))) as T & { __type?: string };
  if (res.ok) return data;
  const code = data.__type?.split('#').pop() ?? `HTTP ${res.status}`;
  throw new AuthError(code, MESSAGES[code] ?? 'Something went wrong. Please try again.');
}

async function initiateAuth(flow: string, parameters: Record<string, string>): Promise<Tokens> {
  const { AuthenticationResult: result } = await call<{
    AuthenticationResult?: { IdToken: string; RefreshToken?: string; ExpiresIn: number };
  }>('InitiateAuth', { AuthFlow: flow, AuthParameters: parameters });
  if (!result) throw new Error('This account needs an extra step that Huddle doesn’t support yet.');
  return {
    idToken: result.IdToken,
    refreshToken: result.RefreshToken ?? parameters.REFRESH_TOKEN ?? null,
    expiresAt: Date.now() + result.ExpiresIn * 1000,
  };
}

export const passwordSignIn = (email: string, password: string) =>
  initiateAuth('USER_PASSWORD_AUTH', { USERNAME: email, PASSWORD: password });

export const refreshSession = (refreshToken: string) =>
  initiateAuth('REFRESH_TOKEN_AUTH', { REFRESH_TOKEN: refreshToken });

/** True when Cognito has already confirmed the account, so no emailed code is needed. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { UserConfirmed } = await call<{ UserConfirmed: boolean }>('SignUp', {
    Username: email,
    Password: password,
    UserAttributes: [{ Name: 'email', Value: email }],
  });
  return UserConfirmed;
}

export const confirmSignUp = (email: string, code: string) =>
  call<object>('ConfirmSignUp', { Username: email, ConfirmationCode: code });

export const resendConfirmationCode = (email: string) => call<object>('ResendConfirmationCode', { Username: email });

export const sendResetCode = (email: string) => call<object>('ForgotPassword', { Username: email });

export const confirmNewPassword = (email: string, code: string, password: string) =>
  call<object>('ConfirmForgotPassword', { Username: email, ConfirmationCode: code, Password: password });

export const revokeSession = (refreshToken: string) => call<object>('RevokeToken', { Token: refreshToken });
