import type { PrizeImageItem, PrizeImageSource, CardMediaType } from '../types/nyvora';

export function extractImageIdFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(/\/api\/v1\/prizes\/images\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error('Selected file is empty.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl.startsWith('data:image/')) {
    throw new Error(`"${file.name}" is not a supported image file. Please select JPG, PNG, or WebP.`);
  }

  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            `Browser cannot decode "${file.name}" (${file.type || 'unknown format'}). Please upload JPG, PNG, or WebP.`
          )
        );
      el.src = rawDataUrl;
    });
  } catch (err) {
    throw err instanceof Error
      ? err
      : new Error(`Unsupported or corrupted image file "${file.name}".`);
  }

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) {
    throw new Error(`Image "${file.name}" has zero dimensions.`);
  }

  // Keep under ~110KB dataUrl where possible so each upload fits cleanly in a single FD53 row
  // without chunk fragmentation, while preserving crisp card display quality.
  const TARGET_SINGLE_ROW_DATA_URL_LEN = 110_000;
  const MAX_SERVER_DATA_URL_LEN = 11_500_000;

  if (rawDataUrl.length <= TARGET_SINGLE_ROW_DATA_URL_LEN && Math.max(naturalW, naturalH) <= 960) {
    return rawDataUrl;
  }

  const renderCanvas = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#0F141E';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let best = rawDataUrl;
  const attempts: Array<[number, number]> = [
    [960, 0.82],
    [960, 0.72],
    [840, 0.64],
    [720, 0.56],
  ];

  for (const [dim, q] of attempts) {
    const candidate = renderCanvas(dim, q);
    if (candidate && candidate.length < best.length) {
      best = candidate;
    }
    if (best.length <= TARGET_SINGLE_ROW_DATA_URL_LEN) {
      return best;
    }
  }

  if (best.length > MAX_SERVER_DATA_URL_LEN) {
    throw new Error(`"${file.name}" is too large even after compression. Please pick a smaller image.`);
  }
  return best;
}

export function inferCardMediaType(item: PrizeImageItem): CardMediaType {
  const mt = String(item.mediaType || '').toLowerCase();
  if (mt === 'video') return 'video';
  if (mt === 'image') return 'image';
  const mime = String(item.mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  const url = String(item.imageUrl || '').toLowerCase();
  if (/\.(mp4|webm|mov|ogg)(\?|$)/.test(url)) return 'video';
  return 'image';
}

export function isVideoFile(file: File): boolean {
  const type = String(file?.type || '').toLowerCase();
  if (type.startsWith('video/')) return true;
  const name = String(file?.name || '').toLowerCase();
  return /\.(mp4|webm|mov|ogg|mkv|avi|m4v)$/.test(name);
}

export function isImageFile(file: File): boolean {
  const type = String(file?.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  const name = String(file?.name || '').toLowerCase();
  return /\.(png|jpe?g|webp|gif)$/.test(name);
}

export const CARD_MEDIA_ACCEPT = 'image/png,image/jpeg,image/jpg,image/webp,video/mp4,video/webm,video/quicktime,video/ogg';
export const MAX_CARD_VIDEO_BYTES = 15 * 1024 * 1024;
export const MAX_CARD_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateCardMediaFile(file: File): { ok: true; mediaType: CardMediaType } | { ok: false; message: string } {
  if (!file || file.size === 0) {
    return { ok: false, message: 'Selected file is empty.' };
  }
  if (isVideoFile(file)) {
    if (file.size > MAX_CARD_VIDEO_BYTES) {
      return { ok: false, message: `"${file.name}" is too large. Videos must be under 15 MB.` };
    }
    const type = String(file.type || '').toLowerCase();
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', ''];
    if (type && !allowed.includes(type)) {
      return { ok: false, message: `"${file.name}" is not a supported video format. Use MP4, WebM, MOV, or OGG.` };
    }
    return { ok: true, mediaType: 'video' };
  }
  if (isImageFile(file)) {
    if (file.size > MAX_CARD_IMAGE_BYTES) {
      return { ok: false, message: `"${file.name}" is too large. Images must be under 5 MB.` };
    }
    return { ok: true, mediaType: 'image' };
  }
  return { ok: false, message: `"${file.name}" is not a supported image or video file.` };
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function normalizePrizeImageList(items: PrizeImageItem[]): PrizeImageItem[] {
  const realPhotos = items.filter((img) => img.source !== 'fallback_placeholder');
  const pool = realPhotos.length > 0 ? realPhotos : items;
  const seen = new Set<string>();
  const deduped: PrizeImageItem[] = [];
  for (const img of pool) {
    const url = String(img.imageUrl || '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const mediaType = inferCardMediaType(img);
    deduped.push({
      ...img,
      imageId: img.imageId || extractImageIdFromUrl(url),
      imageUrl: url,
      source: (img.source as PrizeImageSource) || 'upload',
      isPrimary: Boolean(img.isPrimary),
      mediaType,
      mimeType: img.mimeType || null,
      posterUrl: img.posterUrl || null,
    });
  }
  if (deduped.length > 0 && !deduped.some((i) => i.isPrimary)) {
    deduped[0] = { ...deduped[0], isPrimary: true };
  }
  return deduped;
}

export const CARD_MEDIA_ACCEPT = 'image/*,video/mp4,video/webm,video/ogg,video/quicktime';

export async function fileToDataUrl(file: File): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error('Selected file is empty.');
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function inferCardMediaType(item: any): 'image' | 'video' {
  if (!item) return 'image';
  if (item.mediaType === 'video') return 'video';
  const url = String(item.imageUrl || item.url || item.src || '').toLowerCase();
  if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/.test(url)) return 'video';
  return 'image';
}

export function validateCardMediaFile(file: File): {
  ok: boolean;
  message?: string;
  mediaType?: 'image' | 'video';
} {
  if (!file) return { ok: false, message: 'No file selected.' };
  const type = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  const isVideo = type.startsWith('video/') || /\.(mp4|webm|ogg|mov|m4v)$/.test(name);
  const isImage = type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(name);
  if (!isVideo && !isImage) {
    return { ok: false, message: `"${file.name}" is not a supported image or video file.` };
  }
  if (isVideo && file.size > 50 * 1024 * 1024) {
    return { ok: false, message: `"${file.name}" is too large (max 50MB for video).` };
  }
  if (isImage && file.size > 15 * 1024 * 1024) {
    return { ok: false, message: `"${file.name}" is too large (max 15MB for image).` };
  }
  return { ok: true, mediaType: isVideo ? 'video' : 'image' };
}
