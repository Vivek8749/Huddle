import type { Config } from '../config.js';
import type { Repository } from '../data/repository.js';
import type { AiClient } from '../integrations/ai-client.js';
import type { Bus } from '../integrations/bus.js';
import type { Mailer } from '../integrations/mailer.js';
import type { Moderator } from '../integrations/moderation.js';
import type { Speech } from '../integrations/speech.js';
import type { MediaStorage } from '../integrations/storage.js';

/** Everything a service may depend on. Built once per process in container.ts. */
export interface Deps {
  config: Config;
  repo: Repository;
  ai: AiClient;
  mailer: Mailer;
  bus: Bus;
  speech: Speech;
  storage: MediaStorage;
  moderator: Moderator;
  now: () => Date;
}

/** Run async work over items with bounded concurrency (keeps SES within its send rate). */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}
