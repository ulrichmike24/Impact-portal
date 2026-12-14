import type { PublicProfile } from '../types/domain';

export const MAX_INLINE_IMAGE_DATA_URL_LENGTH = 180_000;

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function slugify(input: string): string {
  const base = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return base || 'profile';
}

export function sanitizeExternalUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return undefined;
}

export function isSafeImageUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || /[\x00-\x1f\x7f<>'"]/.test(trimmed)) return false;

  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 200_000;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.length <= 2000 && !/\s/.test(trimmed);
  }
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) {
    return trimmed.length <= 500 && !/\s/.test(trimmed);
  }
  return false;
}

export function sanitizeImageUrl(url?: string): string | undefined {
  if (!isSafeImageUrl(url)) return undefined;
  return url!.trim();
}

export function isRasterImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const lowerName = (file.name || '').toLowerCase();
  if (mime === 'image/svg+xml' || lowerName.endsWith('.svg') || lowerName.endsWith('.svgz')) {
    return false;
  }
  if (mime.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(lowerName);
}

export function calculateProfileCompletion(
  profile: Partial<PublicProfile>,
  counts: { skills?: number; experiences?: number; educations?: number; projects?: number } = {},
): number {
  let score = 0;
  if (profile.displayName && profile.displayName.length >= 2) score += 12;
  if (profile.headline && profile.headline.length >= 2) score += 12;
  if (profile.biography && profile.biography.length >= 20) score += 12;
  if (profile.country && profile.city) score += 10;
  if (profile.profession && profile.industry) score += 12;
  if (profile.availability && profile.preferredEmploymentType) score += 8;
  if ((counts.skills ?? profile.skillsList?.length ?? 0) > 0) score += 12;
  if ((counts.experiences ?? 0) > 0) score += 8;
  if ((counts.educations ?? 0) > 0) score += 6;
  if ((counts.projects ?? 0) > 0) score += 8;
  return Math.min(100, score);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('IMAGE_DECODE_FAILED'));
      }
    };
    reader.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('IMAGE_DECODE_FAILED'));
    }, 10000);
    const img = new Image();
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('IMAGE_DECODE_FAILED'));
    };
    img.src = src;
  });
}

interface DecodedImageSource {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  cleanup: () => void;
}

async function decodeImageSource(file: File): Promise<DecodedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width || 1,
        height: bitmap.height || 1,
        draw: (ctx, width, height) => ctx.drawImage(bitmap, 0, 0, width, height),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // Ignore close failures
          }
        },
      };
    } catch {
      // Fallback to object URL / FileReader below
    }
  }

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(objectUrl);
      return {
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
        draw: (ctx, width, height) => ctx.drawImage(img, 0, 0, width, height),
        cleanup: () => {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // Ignore revoke failures
          }
        },
      };
    } catch {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke failures
      }
    }
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  return {
    width: img.naturalWidth || img.width || 1,
    height: img.naturalHeight || img.height || 1,
    draw: (ctx, width, height) => ctx.drawImage(img, 0, 0, width, height),
    cleanup: () => undefined,
  };
}

export async function compressImageToDataUrl(
  file: File,
  options: {
    maxDimension?: number;
    initialQuality?: number;
    maxDataUrlLength?: number;
  } = {},
): Promise<string> {
  if (!isRasterImageFile(file)) {
    throw new Error('UNSUPPORTED_IMAGE_FILE');
  }

  const decoded = await decodeImageSource(file);

  try {
    const maxLength = Math.min(options.maxDataUrlLength ?? MAX_INLINE_IMAGE_DATA_URL_LENGTH, 195_000);
    let currentDim = options.maxDimension ?? 640;
    const qualities = [options.initialQuality ?? 0.84, 0.72, 0.58, 0.45, 0.36, 0.32];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('IMAGE_DECODE_FAILED');
    }

    for (let pass = 0; pass < 7; pass++) {
      const scale = Math.min(1, currentDim / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      decoded.draw(ctx, width, height);

      for (const q of qualities) {
        const encoded = canvas.toDataURL('image/jpeg', q);
        if (encoded.length <= maxLength && isSafeImageUrl(encoded)) {
          return encoded;
        }
      }

      if (currentDim <= 96) break;
      currentDim = Math.max(96, Math.round(currentDim * 0.68));
    }

    const fallback = canvas.toDataURL('image/jpeg', 0.32);
    if (fallback.length <= 195_000 && isSafeImageUrl(fallback)) {
      return fallback;
    }

    canvas.width = 80;
    canvas.height = Math.max(40, Math.round((80 * decoded.height) / decoded.width));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    decoded.draw(ctx, canvas.width, canvas.height);
    const tiny = canvas.toDataURL('image/jpeg', 0.32);
    if (tiny.length <= 195_000 && isSafeImageUrl(tiny)) {
      return tiny;
    }
    throw new Error('IMAGE_TOO_LARGE');
  } finally {
    decoded.cleanup();
  }
}

export async function compressImageFile(file: File, maxDimension = 1024, quality = 0.82): Promise<Blob> {
  const decoded = await decodeImageSource(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    decoded.draw(ctx, width, height);
    return await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        'image/jpeg',
        quality,
      );
    });
  } finally {
    decoded.cleanup();
  }
}

export function formatFirestoreDate(value: unknown, lang: 'fr' | 'en' = 'fr'): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
