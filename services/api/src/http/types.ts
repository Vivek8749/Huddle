/** Transport-neutral request/response used by routes; adapters convert Lambda and Node HTTP. */

export interface AuthUser {
  id: string;
  email: string | null;
  /** False when Cognito hasn't confirmed the address. Absent in local development, which can't. */
  emailVerified?: boolean;
}

export interface ApiRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
  user: AuthUser | null;
}

export type ApiResponse =
  | { status: number; json: unknown; headers?: Record<string, string> }
  | { status: number; binary: Buffer; contentType: string; headers?: Record<string, string> }
  | { status: number; text: string; contentType: string; headers?: Record<string, string> };

export const json = (status: number, body: unknown, headers?: Record<string, string>): ApiResponse => ({
  status,
  json: body,
  headers,
});
