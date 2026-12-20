/**
 * Configuration from environment variables. Every AWS integration has a local
 * stand-in, chosen by which variables are set, so the whole app runs on a laptop
 * with no AWS account (and no spend) during development.
 */
import { resolve } from 'node:path';
import type { DailyCaps } from './integrations/daily-cap.js';

export interface Config {
  region: string;
  /** Base URL guests open, used for links in emails. */
  publicBaseUrl: string;
  auth: { mode: 'dev' } | { mode: 'cognito'; domain: string; clientId: string };
  table: { kind: 'dynamodb'; name: string } | { kind: 'file'; path: string };
  ai: { kind: 'lambda'; functionName: string } | { kind: 'http'; url: string };
  aiProviderLabel: string;
  mail: { kind: 'ses'; from: string } | { kind: 'outbox'; dir: string };
  bus: { kind: 'eventbridge'; busName: string } | { kind: 'inprocess' };
  speech: { kind: 'polly'; voiceId: string } | { kind: 'none' };
  media: { kind: 's3'; bucket: string } | { kind: 'local'; dir: string };
  /** Where browsers load photos and videos from. Empty when the site serves /media itself. */
  mediaBaseUrl: string;
  moderation: 'rekognition' | 'none';
  dailyCaps: DailyCaps;
  limits: { aiCallsPerEventPerDay: number; eventsPerOwner: number; guestQuestionsPerDay: number };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = resolve(env.DATA_DIR ?? '.data');
  const region = env.AWS_REGION ?? 'us-east-1';
  return {
    region,
    publicBaseUrl: (env.PUBLIC_BASE_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
    auth:
      env.AUTH_MODE === 'cognito'
        ? { mode: 'cognito', domain: required(env, 'COGNITO_DOMAIN'), clientId: required(env, 'COGNITO_CLIENT_ID') }
        : { mode: 'dev' },
    table: env.TABLE_NAME ? { kind: 'dynamodb', name: env.TABLE_NAME } : { kind: 'file', path: resolve(dataDir, 'db.json') },
    ai: env.AI_FUNCTION_NAME
      ? { kind: 'lambda', functionName: env.AI_FUNCTION_NAME }
      : { kind: 'http', url: (env.AI_URL ?? 'http://127.0.0.1:8788').replace(/\/$/, '') },
    aiProviderLabel: env.AI_PROVIDER_LABEL ?? (env.AI_FUNCTION_NAME ? 'Amazon Bedrock' : 'local AI service'),
    mail: env.MAIL_FROM ? { kind: 'ses', from: env.MAIL_FROM } : { kind: 'outbox', dir: resolve(dataDir, 'outbox') },
    bus: env.EVENT_BUS_NAME ? { kind: 'eventbridge', busName: env.EVENT_BUS_NAME } : { kind: 'inprocess' },
    speech: env.SPEECH === 'polly' ? { kind: 'polly', voiceId: env.POLLY_VOICE ?? 'Kajal' } : { kind: 'none' },
    media: env.MEDIA_BUCKET ? { kind: 's3', bucket: env.MEDIA_BUCKET } : { kind: 'local', dir: resolve(dataDir, 'media') },
    mediaBaseUrl: (env.MEDIA_BASE_URL ?? '').replace(/\/$/, ''),
    dailyCaps: { ai: cap(env.AI_CALLS_PER_DAY), speech: cap(env.SPEECH_PER_DAY), moderation: cap(env.MODERATION_PER_DAY) },
    moderation: env.MODERATION === 'rekognition' ? 'rekognition' : 'none',
    limits: {
      aiCallsPerEventPerDay: Number(env.AI_CALLS_PER_EVENT_PER_DAY ?? 60),
      eventsPerOwner: Number(env.EVENTS_PER_OWNER ?? 20),
      guestQuestionsPerDay: Number(env.GUEST_QUESTIONS_PER_DAY ?? 300),
    },
  };
}

const cap = (value: string | undefined): number | null => (value ? Number(value) : null);

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}
