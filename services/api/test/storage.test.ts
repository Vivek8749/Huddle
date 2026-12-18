import { afterEach, describe, expect, it, vi } from 'vitest';
import { S3Storage } from '../src/integrations/storage.js';

describe('S3Storage uploadTarget', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('signs a nonempty upload without an empty-body checksum', async () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-access-key');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-secret-key');
    vi.stubEnv('AWS_EC2_METADATA_DISABLED', 'true');

    const target = await new S3Storage('huddle-test-bucket', 'us-east-1').uploadTarget(
      'events/photo.jpg',
      'image/jpeg',
      4096,
    );
    const url = new URL(target.url);
    const signedHeaders = url.searchParams.get('X-Amz-SignedHeaders')?.split(';') ?? [];
    const checksumFields = [...url.searchParams.keys()].filter((key) => /checksum/i.test(key));

    expect(target.method).toBe('PUT');
    expect(target.headers).toEqual({ 'content-type': 'image/jpeg' });
    expect(signedHeaders).toContain('content-length');
    expect(signedHeaders).toContain('content-type');
    expect(checksumFields).toEqual([]);
  });
});
