import { supabase } from './supabase';

export interface CompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  skipBelowBytes?: number;
}

/**
 * Compresses an image File client-side using Canvas before uploading to Supabase Storage.
 * Converts large phone photos (2–8 MB) down to ~80–180 KB JPEG without losing readability.
 * Non-image files, SVGs, GIFs, and already-small files are returned untouched.
 */
export async function compressImageFile(
  file: File,
  options: CompressOptions = {},
): Promise<File> {
  const {
    maxWidth = 1280,
    maxHeight = 1280,
    quality = 0.78,
    skipBelowBytes = 90 * 1024, // 90 KB
  } = options;

  if (!file.type.startsWith('image/')) return file;
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
  if (file.size <= skipBelowBytes) return file;

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = dataUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > maxWidth || height > maxHeight) {
      const ratio = Math.min(maxWidth / width, maxHeight / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // White background in case of transparent PNG converted to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality),
    );
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

/**
 * Extracts bucket name & object path from a Supabase public Storage URL
 * and deletes the file safely (non-blocking).
 * Cloudinary URLs are routed to the cloudinary-media Edge Function instead.
 */
import { isCloudinaryUrl, parseCloudinaryUrl, destroyCloudinaryAsset } from './cloudinary';

export async function deleteStorageFileByUrl(publicUrl?: string | null): Promise<void> {
  if (!publicUrl) return;
  if (isCloudinaryUrl(publicUrl)) {
    console.log('[Cloudinary] deleteStorageFileByUrl called with:', publicUrl);
    const parsed = parseCloudinaryUrl(publicUrl);
    console.log('[Cloudinary] parsed result:', parsed);
    if (parsed) void destroyCloudinaryAsset(parsed.publicId, parsed.resourceType);
    return;
  }
  if (!publicUrl.includes('/storage/v1/object/public/')) return;
  try {
    const marker = '/storage/v1/object/public/';
    const idx = publicUrl.indexOf(marker);
    if (idx === -1) return;

    const remainder = publicUrl.slice(idx + marker.length).split('?')[0];
    const slashIdx = remainder.indexOf('/');
    if (slashIdx === -1) return;

    const bucket = decodeURIComponent(remainder.slice(0, slashIdx));
    const path = decodeURIComponent(remainder.slice(slashIdx + 1));
    if (!bucket || !path) return;

    await supabase.storage.from(bucket).remove([path]);
  } catch {
    // Non-blocking cleanup
  }
}
