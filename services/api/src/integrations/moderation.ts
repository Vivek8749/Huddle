/**
 * Pages are public, so uploaded images are checked before they can appear on one
 * (Amazon Rekognition content moderation on the small thumbnail: one cheap call per upload).
 */
import { DetectModerationLabelsCommand, RekognitionClient } from '@aws-sdk/client-rekognition';
import type { Spend } from './daily-cap.js';

export interface Moderator {
  /** Returns the reason an image is not allowed, or null if it's fine. */
  check(image: Buffer): Promise<string | null>;
}

// Top-level Rekognition categories that never belong on an event page.
// (Alcohol, swimwear and similar are left alone: galas and pool parties are events too.)
const BLOCKED = new Set(['Explicit', 'Explicit Nudity', 'Violence', 'Graphic Violence', 'Visually Disturbing', 'Hate Symbols']);

export class RekognitionModerator implements Moderator {
  private readonly rekognition: RekognitionClient;

  constructor(
    region: string,
    private readonly spend: Spend,
  ) {
    this.rekognition = new RekognitionClient({ region });
  }

  async check(image: Buffer): Promise<string | null> {
    await this.spend();
    const out = await this.rekognition.send(new DetectModerationLabelsCommand({ Image: { Bytes: image }, MinConfidence: 80 }));
    const hit = (out.ModerationLabels ?? []).find((l) => BLOCKED.has(l.Name ?? '') || BLOCKED.has(l.ParentName ?? ''));
    return hit ? `This image can't be used on a public page (${(hit.ParentName || hit.Name || 'flagged').toLowerCase()}).` : null;
  }
}

export class NoModerator implements Moderator {
  async check(): Promise<string | null> {
    return null;
  }
}
