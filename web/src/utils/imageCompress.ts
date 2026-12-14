export interface CompressedBillImage {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  filename: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to read image file'));
    img.src = src;
  });
}

/**
 * Compresses and resizes a supplier bill image using HTML5 Canvas into a clean
 * JPEG (max dimension 1400px, targeting <= 250 KB) before uploading to Cloudinary.
 */
export async function compressBillImageFile(
  file: File,
  opts: { maxDimension?: number; targetBytes?: number } = {}
): Promise<CompressedBillImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const maxDim = opts.maxDimension ?? 1400;
  const targetBytes = opts.targetBytes ?? 250 * 1024;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Selected image has invalid dimensions.');
    }

    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.82, 0.72, 0.6, 0.48];
    let bestDataUrl = canvas.toDataURL('image/jpeg', qualities[0]);
    let bestBytes = estimateBase64Bytes(bestDataUrl);

    for (let i = 1; i < qualities.length && bestBytes > targetBytes; i += 1) {
      const candidate = canvas.toDataURL('image/jpeg', qualities[i]);
      const candidateBytes = estimateBase64Bytes(candidate);
      if (candidateBytes < bestBytes) {
        bestDataUrl = candidate;
        bestBytes = candidateBytes;
      }
    }

    return {
      dataUrl: bestDataUrl,
      originalBytes: file.size,
      compressedBytes: bestBytes,
      width,
      height,
      filename: file.name,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
