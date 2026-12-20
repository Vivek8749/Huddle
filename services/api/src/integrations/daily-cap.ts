/** Site-wide daily limits on the services that charge per use, so a busy day or abuse can't run up a bill. */
import type { Repository } from '../data/repository.js';
import { tooMany } from '../http/errors.js';

export type PaidService = 'ai' | 'speech' | 'moderation';
/** Uses allowed per day, or null for no limit. */
export type DailyCaps = Record<PaidService, number | null>;
/** Counts one use. Throws once today's are used up. */
export type Spend = () => Promise<void>;

const MESSAGES: Record<PaidService, string> = {
  ai: 'The assistant has reached today’s limit for this site. Edits by hand still work.',
  speech: 'Spoken updates have reached today’s limit for this site. The update is in writing on this page.',
  moderation: 'This site has reached today’s limit for photo and video uploads. Try again tomorrow.',
};

export function dailySpend(service: PaidService, caps: DailyCaps, repo: Repository, now: () => Date): Spend {
  return async () => {
    const cap = caps[service];
    if (cap !== null && (await repo.countUse(`SITE#${service}`, now())) > cap) throw tooMany(MESSAGES[service]);
  };
}
