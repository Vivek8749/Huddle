import { z } from 'zod';
import type { Change } from './diff.js';

export const ForwardInput = z.object({
  consent: z.literal(true),
  question: z.string().trim().min(1).max(500),
}).strict();
export const ReplyInput = z.object({ answer: z.string().trim().min(1).max(2000) });
export const ReceiptInput = z.object({ id: z.uuid(), token: z.string().length(24) });
export type Receipt = z.infer<typeof ReceiptInput>;
export interface GuestQuestion {
  id: string;
  question: string;
  createdAt: string;
  answer: string | null;
  answeredAt: string | null;
  answeredBy: string | null;
}

export interface DraftChange {
  at: string;
  source: 'assistant' | 'manual' | 'discard';
  actor: string;
  title: string;
  created: boolean;
  changes: Change[];
}
