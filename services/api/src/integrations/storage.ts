/**
 * Where organizers' photos and videos live. In AWS: a private S3 bucket that browsers upload
 * to directly with presigned URLs (the bytes never pass through Lambda), served via CloudFront
 * under /media/*. Locally: files under .data/media, served by the dev server.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { UploadTarget } from '@huddle/contracts';

export interface StoredObject {
  size: number;
  contentType: string;
}

export interface MediaStorage {
  /** A URL the browser can PUT exactly this object to, for a few minutes. */
  uploadTarget(key: string, contentType: string, size: number): Promise<UploadTarget>;
  head(key: string): Promise<StoredObject | null>;
  read(key: string): Promise<Buffer>;
  remove(keys: string[]): Promise<void>;
}

const UPLOAD_TTL_SECONDS = 600;

export class S3Storage implements MediaStorage {
  private readonly s3: S3Client;

  constructor(private readonly bucket: string, region: string) {
    // Presigned browser PUTs have no SDK-managed body, so avoid signing an empty-body checksum.
    this.s3 = new S3Client({ region, requestChecksumCalculation: 'WHEN_REQUIRED' });
  }

  async uploadTarget(key: string, contentType: string, size: number): Promise<UploadTarget> {
    // Content type and length are signed, so the browser can't upload something bigger or different.
    const command = new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: size });
    const url = await getSignedUrl(this.s3, command, { expiresIn: UPLOAD_TTL_SECONDS, signableHeaders: new Set(['content-type', 'content-length']) });
    return { url, method: 'PUT', headers: { 'content-type': contentType } };
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const out = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: out.ContentLength ?? 0, contentType: out.ContentType ?? '' };
    } catch (err) {
      if ((err as { name?: string }).name === 'NotFound') return null;
      throw err;
    }
  }

  async read(key: string): Promise<Buffer> {
    const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await out.Body!.transformToByteArray());
  }

  async remove(keys: string[]): Promise<void> {
    if (!keys.length) return;
    await this.s3.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true } }));
  }
}

/** Local stand-in. Upload URLs carry an HMAC so only the API can hand them out. */
export class LocalStorage implements MediaStorage {
  private readonly secret = randomBytes(32);

  constructor(readonly dir: string) {}

  async uploadTarget(key: string, contentType: string, size: number): Promise<UploadTarget> {
    const expires = Math.floor(Date.now() / 1000) + UPLOAD_TTL_SECONDS;
    const sig = this.sign(key, contentType, size, expires);
    const query = new URLSearchParams({ key, size: String(size), expires: String(expires), sig });
    return { url: `/api/dev-uploads?${query}`, method: 'PUT', headers: { 'content-type': contentType } };
  }

  /** Called by the dev server for PUT /api/dev-uploads. */
  async acceptUpload(query: URLSearchParams, contentType: string, body: Buffer): Promise<boolean> {
    const key = query.get('key') ?? '';
    const size = Number(query.get('size'));
    const expires = Number(query.get('expires'));
    const sig = Buffer.from(query.get('sig') ?? '', 'hex');
    const expected = Buffer.from(this.sign(key, contentType, size, expires), 'hex');
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
    if (expires < Date.now() / 1000 || body.length !== size) return false;
    const path = this.path(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    await writeFile(`${path}.type`, contentType);
    return true;
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const info = await stat(this.path(key));
      return { size: info.size, contentType: await readFile(`${this.path(key)}.type`, 'utf8').catch(() => '') };
    } catch {
      return null;
    }
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async remove(keys: string[]): Promise<void> {
    await Promise.all(keys.flatMap((k) => [rm(this.path(k), { force: true }), rm(`${this.path(k)}.type`, { force: true })]));
  }

  /** Absolute file path for a key, refusing anything that escapes the media folder. */
  path(key: string): string {
    const root = resolve(this.dir);
    const full = resolve(root, key);
    if (!full.startsWith(root + sep)) throw new Error('invalid media key');
    return full;
  }

  private sign(key: string, contentType: string, size: number, expires: number): string {
    return createHmac('sha256', this.secret).update(`${key}\n${contentType}\n${size}\n${expires}`).digest('hex');
  }
}
