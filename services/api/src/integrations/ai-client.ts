/**
 * Client for the Python AI service. In AWS it invokes the AI Lambda directly
 * (IAM-authenticated, never public); locally it calls the FastAPI dev server.
 */
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { ApiError } from '../http/errors.js';
import type { Spend } from './daily-cap.js';

export type AiAction = 'assist' | 'brief' | 'invitation' | 'ask' | 'design';

interface AiEnvelope<T> {
  ok: boolean;
  status: number;
  data?: T;
  model?: string;
  error?: { code: string; message: string; retryable: boolean };
}

export interface AiClient {
  call<T>(action: AiAction, payload: unknown): Promise<T>;
}

export class LambdaAiClient implements AiClient {
  private readonly lambda: LambdaClient;

  constructor(
    private readonly functionName: string,
    region: string,
    private readonly spend: Spend,
  ) {
    this.lambda = new LambdaClient({ region });
  }

  async call<T>(action: AiAction, payload: unknown): Promise<T> {
    await this.spend();
    const out = await this.lambda.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        Payload: Buffer.from(JSON.stringify({ action, payload })),
      }),
    );
    if (out.FunctionError) {
      console.error('AI Lambda failed', out.FunctionError, out.Payload && Buffer.from(out.Payload).toString('utf8'));
      throw new ApiError(502, 'ai_failed', 'The AI service failed. Please try again.');
    }
    return unwrap<T>(JSON.parse(Buffer.from(out.Payload ?? []).toString('utf8')) as AiEnvelope<T>);
  }
}

export class HttpAiClient implements AiClient {
  constructor(private readonly baseUrl: string) {}

  async call<T>(action: AiAction, payload: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(190_000),
      });
    } catch (err) {
      console.error('AI service unreachable', err);
      throw new ApiError(503, 'ai_unavailable', `The AI service at ${this.baseUrl} is not running.`);
    }
    return unwrap<T>((await response.json()) as AiEnvelope<T>);
  }
}

function unwrap<T>(envelope: AiEnvelope<T>): T {
  if (envelope.ok && envelope.data !== undefined) return envelope.data;
  const err = envelope.error ?? { code: 'ai_failed', message: 'The AI service failed.', retryable: false };
  if (err.code === 'bad_request') {
    // Our request didn't match the AI contract: a bug on our side, not the user's.
    console.error('AI contract mismatch', err.message);
    throw new ApiError(502, 'ai_contract', 'The assistant could not read this event. Please report this.');
  }
  throw new ApiError(err.retryable ? 503 : 502, `ai_${err.code}`, err.message);
}
