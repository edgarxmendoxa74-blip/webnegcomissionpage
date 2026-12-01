/**
 * Cloudinary media uploads (images + videos).
 *
 * Uses an UNSIGNED upload preset so no API secret ever touches the browser.
 * Setup (one-time, in Cloudinary dashboard):
 *   Settings → Upload → Add upload preset → Signing Mode: Unsigned
 *   - Restrict allowed formats to images/videos as needed
 *   - Optionally set a max file size
 * Then set in .env:
 *   VITE_CLOUDINARY_CLOUD_NAME=...
 *   VITE_CLOUDINARY_UPLOAD_PRESET=...
 */

import { supabase } from './supabase';

const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';

export const MAX_VIDEO_MB = 50;
export const MAX_IMAGE_MB = 10; // Cloudinary free plan cap

export interface CloudinaryUploadResult {
  url: string;        // secure_url
  publicId: string;   // needed for deletion later
  bytes: number;
}

async function upload(file: File, folder: string, resourceType: 'image' | 'video'): Promise<CloudinaryUploadResult> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error('Cloudinary is not configured. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET.');
  }

  const maxBytes = resourceType === 'video' ? MAX_VIDEO_MB : MAX_IMAGE_MB;
  if (file.size > maxBytes * 1024 * 1024) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`File is too large (${mb} MB). Maximum is ${maxBytes} MB.`);
  }

  const form = new FormData();
  form.append('file', file);
  form.append('upload_preset', UPLOAD_PRESET);
  form.append('folder', folder); // e.g. 'webnegosyo/proofs'

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    let msg = `Upload failed (HTTP ${res.status})`;
    try {
      const body = await res.json();
      if (body?.error?.message) msg = body.error.message;
    } catch { /* ignore */ }
    throw new Error(msg);
  }

  const data = await res.json();
  return {
    url: data.secure_url,
    publicId: data.public_id,
    bytes: data.bytes || file.size,
  };
}

/** Upload an image (already compressed via compressImageFile is best). */
export const uploadImage = (file: File, folder = 'webnegosyo/images') => upload(file, folder, 'image');

/** Upload a training video (≤ 50 MB). */
export const uploadVideo = (file: File, folder = 'webnegosyo/videos') => upload(file, folder, 'video');

/**
 * Extract public_id and resource type from a Cloudinary delivery URL.
 * URL shape: https://res.cloudinary.com/{cloud}/{type}/upload/v{ver}/{public_id}.{ext}
 */
export function parseCloudinaryUrl(url: string): { publicId: string; resourceType: 'image' | 'video' } | null {
  const m = url.match(/res\.cloudinary\.com\/[^/]+\/(image|video)\/upload\/(?:v\d+\/)?(.+)$/);
  if (!m) return null;
  // Strip the extension from the last path segment
  const publicId = m[2].replace(/\.[^.]+$/, '');
  return { publicId, resourceType: m[1] as 'image' | 'video' };
}

export const isCloudinaryUrl = (url: string): boolean => url.includes('res.cloudinary.com/');

/**
 * Delete a Cloudinary asset. Deletion requires the API secret, so it goes
 * through the `cloudinary-media` Supabase Edge Function (auth required).
 */
export async function destroyCloudinaryAsset(publicId: string, resourceType: 'image' | 'video'): Promise<void> {
  console.log('[Cloudinary] Attempting delete:', { publicId, resourceType });

  // Manually get the session token from sessionStorage (we use sessionStorage, not localStorage)
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;

  if (!accessToken) {
    console.warn('[Cloudinary] No active session, skipping delete');
    return;
  }

  const { data, error } = await supabase.functions.invoke('cloudinary-media', {
    body: { action: 'destroy', publicId, resourceType },
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (error) {
    console.warn('[Cloudinary] Delete edge function error:', error.message);
  } else {
    console.log('[Cloudinary] Delete response:', data);
  }
}
