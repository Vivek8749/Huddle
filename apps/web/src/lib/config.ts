import type { ClientConfig } from '@huddle/contracts';

let cached: Promise<ClientConfig> | null = null;

/** Runtime configuration from the API (auth mode, Cognito client, features). */
export function loadConfig(): Promise<ClientConfig> {
  cached ??= fetch('/api/config')
    .then((r) => {
      if (!r.ok) throw new Error(`config ${r.status}`);
      return r.json() as Promise<ClientConfig>;
    })
    .catch((err) => {
      cached = null;
      throw err;
    });
  return cached;
}
