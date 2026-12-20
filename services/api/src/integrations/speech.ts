/** Spoken version of the latest update (Amazon Polly), for guests who prefer to listen. */
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import type { Spend } from './daily-cap.js';

export interface Speech {
  readonly enabled: boolean;
  synthesize(text: string): Promise<Buffer>;
}

export class PollySpeech implements Speech {
  readonly enabled = true;
  private readonly polly: PollyClient;
  private readonly cache = new Map<string, Buffer>(); // per warm Lambda; keeps repeat plays free

  constructor(
    private readonly voiceId: string,
    region: string,
    private readonly spend: Spend,
  ) {
    this.polly = new PollyClient({ region });
  }

  async synthesize(text: string): Promise<Buffer> {
    const cached = this.cache.get(text);
    if (cached) return cached;
    await this.spend();
    const out = await this.polly.send(
      new SynthesizeSpeechCommand({
        Text: text.slice(0, 2500),
        OutputFormat: 'mp3',
        VoiceId: this.voiceId as never,
        Engine: 'neural',
        LanguageCode: 'en-IN',
      }),
    );
    const audio = Buffer.from(await out.AudioStream!.transformToByteArray());
    if (this.cache.size > 50) this.cache.clear();
    this.cache.set(text, audio);
    return audio;
  }
}

export class NoSpeech implements Speech {
  readonly enabled = false;
  async synthesize(): Promise<Buffer> {
    throw new Error('Speech is not enabled');
  }
}
