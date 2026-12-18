import { ApiError, unauthorized } from './errors.js';
import type { ApiRequest, ApiResponse } from './types.js';

export type Handler = (req: ApiRequest) => Promise<ApiResponse>;

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  auth: boolean;
  handler: Handler;
}

/** Minimal path router: "/api/events/:id/messages" style patterns, no dependencies. */
export class Router {
  private readonly routes: Route[] = [];

  add(method: string, path: string, handler: Handler, options: { auth: boolean }): this {
    const keys: string[] = [];
    const source = path
      .split('/')
      .map((part) => {
        if (part.startsWith(':')) {
          keys.push(part.slice(1));
          return '([^/]+)';
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.routes.push({ method, pattern: new RegExp(`^${source}/?$`), keys, auth: options.auth, handler });
    return this;
  }

  async handle(req: ApiRequest): Promise<ApiResponse> {
    try {
      let pathMatched = false;
      for (const route of this.routes) {
        const match = route.pattern.exec(req.path);
        if (!match) continue;
        pathMatched = true;
        if (route.method !== req.method) continue;
        if (route.auth && !req.user) throw unauthorized();
        route.keys.forEach((key, i) => {
          req.params[key] = decodeURIComponent(match[i + 1] ?? '');
        });
        return await route.handler(req);
      }
      return pathMatched
        ? errorResponse(new ApiError(405, 'method_not_allowed', 'Method not allowed'))
        : errorResponse(new ApiError(404, 'not_found', 'No such endpoint'));
    } catch (err) {
      return errorResponse(err);
    }
  }
}

export function errorResponse(err: unknown): ApiResponse {
  if (err instanceof ApiError) {
    return { status: err.status, json: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  console.error('Unhandled error', err);
  return { status: 500, json: { error: { code: 'internal', message: 'Something went wrong on our side' } } };
}
