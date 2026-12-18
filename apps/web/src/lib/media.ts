/**
 * Photo and video uploads, done in the browser so organizers can drop in whatever their phone
 * took: photos are resized to a sensible JPEG, videos get a poster frame, then both go straight
 * to storage (S3 in the cloud) and the API checks and registers them.
 */
import { MEDIA_LIMITS, type OrganizerEventView, type UploadTarget, VIDEO_TYPES } from '@huddle/contracts';
import { api } from './api';

const MAX_SIDE = 2048;
const THUMB_SIDE = 640;
const MB = 1024 * 1024;

export const ACCEPT = ['image/*', ...VIDEO_TYPES].join(',');

interface Prepared {
  kind: 'image' | 'video';
  contentType: 'image/jpeg' | (typeof VIDEO_TYPES)[number];
  original: Blob;
  thumb: Blob;
  width: number;
  height: number;
  durationSec: number | null;
}

/** Upload one file; returns the new media id and the event view with it added. `onProgress` gets 0..1. */
export async function uploadMedia(
  eventId: string,
  file: File,
  onProgress?: (p: number) => void,
): Promise<{ mediaId: string; view: OrganizerEventView }> {
  const prepared = await prepare(file);
  const ticket = await api.mediaUpload(eventId, {
    kind: prepared.kind,
    contentType: prepared.contentType,
    size: prepared.original.size,
    thumbSize: prepared.thumb.size,
  });
  await put(ticket.thumb, prepared.thumb);
  await put(ticket.original, prepared.original, onProgress);
  const view = await api.registerMedia(eventId, {
    mediaId: ticket.mediaId,
    kind: prepared.kind,
    contentType: prepared.contentType,
    width: prepared.width,
    height: prepared.height,
    durationSec: prepared.durationSec,
  });
  return { mediaId: ticket.mediaId, view };
}

async function prepare(file: File): Promise<Prepared> {
  if ((VIDEO_TYPES as readonly string[]).includes(file.type)) return prepareVideo(file);
  if (file.type.startsWith('video/')) throw new Error(`“${file.name}”: use an MP4, WebM or MOV video.`);
  if (file.type.startsWith('image/')) return prepareImage(file);
  throw new Error(`“${file.name}” isn’t a photo or video.`);
}

async function prepareImage(file: File): Promise<Prepared> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`“${file.name}”: this browser can’t read that photo format. Try a JPEG or PNG.`);
  }
  const original = await toJpeg(bitmap, MAX_SIDE, 0.85);
  const thumb = await toJpeg(bitmap, THUMB_SIDE, 0.8);
  const { width, height } = fit(bitmap.width, bitmap.height, MAX_SIDE);
  bitmap.close();
  if (original.size > MEDIA_LIMITS.imageBytes) throw new Error(`“${file.name}” is too large even after resizing.`);
  return { kind: 'image', contentType: 'image/jpeg', original, thumb, width, height, durationSec: null };
}

async function prepareVideo(file: File): Promise<Prepared> {
  if (file.size > MEDIA_LIMITS.videoBytes) {
    throw new Error(`“${file.name}” is ${Math.round(file.size / MB)} MB. Videos can be up to ${MEDIA_LIMITS.videoBytes / MB} MB.`);
  }
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    await once(video, 'loadedmetadata', `“${file.name}”: this browser can’t play that video.`);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration > MEDIA_LIMITS.videoSeconds) {
      throw new Error(`“${file.name}” is ${Math.round(duration)} s long. Short clips work best: up to ${MEDIA_LIMITS.videoSeconds} s.`);
    }
    video.currentTime = Math.min(1, duration / 2);
    await once(video, 'seeked', `“${file.name}”: couldn’t read a frame from that video.`);
    const thumb = await toJpeg(video, THUMB_SIDE, 0.8, video.videoWidth, video.videoHeight);
    return {
      kind: 'video',
      contentType: file.type as Prepared['contentType'],
      original: file,
      thumb,
      width: video.videoWidth || 1280,
      height: video.videoHeight || 720,
      durationSec: Math.round(duration * 10) / 10,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function fit(w: number, h: number, max: number) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function toJpeg(source: CanvasImageSource, max: number, quality: number, w?: number, h?: number): Promise<Blob> {
  const srcW = w ?? (source as ImageBitmap).width;
  const srcH = h ?? (source as ImageBitmap).height;
  const { width, height } = fit(srcW, srcH, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // transparent PNGs get a white background rather than black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process the image.'))), 'image/jpeg', quality),
  );
}

function once(el: HTMLMediaElement, event: string, message: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), 15_000);
    el.addEventListener(event, () => (window.clearTimeout(timer), resolve()), { once: true });
    el.addEventListener('error', () => (window.clearTimeout(timer), reject(new Error(message))), { once: true });
  });
}

/** PUT with upload progress (fetch can't report it). */
function put(target: UploadTarget, body: Blob, onProgress?: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(target.method, target.url);
    for (const [k, v] of Object.entries(target.headers)) {
      if (!['content-length', 'host'].includes(k.toLowerCase())) xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}). Please try again.`)));
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(body);
  });
}
