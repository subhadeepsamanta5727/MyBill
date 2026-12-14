import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  bytes: number;
  width: number;
  height: number;
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return Boolean(cloudName && apiKey && apiSecret);
}

/**
 * Generates Cloudinary's SHA-1 upload signature over sorted non-empty parameters.
 */
export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .filter((k) => params[k] !== '' && params[k] !== undefined && params[k] !== null)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return crypto
    .createHash('sha1')
    .update(`${serialized}${apiSecret}`)
    .digest('hex');
}

const DATA_URL_IMAGE_RX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;

/**
 * Validates a compressed image data URL and uploads it to Cloudinary using
 * the signed REST Upload API (no external SDK required).
 */
export async function uploadCompressedImageToCloudinary(
  imageDataUrl: string,
  folderOverride?: string
): Promise<CloudinaryUploadResult> {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      400,
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server/.env.'
    );
  }

  const trimmed = imageDataUrl.trim();
  const match = DATA_URL_IMAGE_RX.exec(trimmed);
  if (!match) {
    throw new AppError(400, 'Invalid image format. Upload a JPEG, PNG, or WebP image.');
  }

  const rawBytes = Buffer.byteLength(match[2], 'base64');
  if (rawBytes <= 0 || rawBytes > 3 * 1024 * 1024) {
    throw new AppError(400, 'Compressed image size must be under 3 MB.');
  }

  const { cloudName, apiKey, apiSecret, folder: defaultFolder } = env.cloudinary;
  const folder = (folderOverride ?? defaultFolder).trim() || 'mybill/purchases';
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ folder, timestamp }, apiSecret);

  const form = new FormData();
  form.append('file', trimmed);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const payload = (await res.json()) as {
    secure_url?: string;
    url?: string;
    public_id?: string;
    bytes?: number;
    width?: number;
    height?: number;
    error?: { message?: string };
  };

  if (!res.ok || !(payload.secure_url || payload.url)) {
    throw new AppError(
      502,
      payload.error?.message
        ? `Cloudinary upload failed: ${payload.error.message}`
        : `Cloudinary upload failed (HTTP ${res.status})`
    );
  }

  return {
    url: payload.secure_url || payload.url || '',
    publicId: payload.public_id || '',
    bytes: payload.bytes ?? rawBytes,
    width: payload.width ?? 0,
    height: payload.height ?? 0,
  };
}
