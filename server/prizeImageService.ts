import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { GoogleGenAI } from '@google/genai';
import { fd53InsertRow, fd53ListRows, fd53PatchRow, invalidateFd53TableCache, unwrapFd53Row, type Fd53RawRow } from './fd53Client.ts';
import type { PrizeImageSource, PrizeSpec, PrizeType } from './gameBuilderSchema.ts';

export interface StoredPrizeImage {
  imageId: string;
  cardId: string | null;
  prizeType: PrizeType;
  mimeType: string;
  buffer: Buffer;
  prompt: string;
  source: PrizeImageSource;
  fallbackPlaceholder: boolean;
  createdBy: string;
  createdAt: string;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_UPLOAD_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
]);
const UPLOADS_PRIZES_DIR = path.resolve(process.cwd(), 'uploads', 'prizes');
const memoryImageCache = new Map<string, StoredPrizeImage>();

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_PRIZES_DIR)) {
    fs.mkdirSync(UPLOADS_PRIZES_DIR, { recursive: true });
  }
}

function extForMime(mimeType: string): string {
  const m = String(mimeType || '').trim().toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/webp') return 'webp';
  if (m === 'video/mp4') return 'mp4';
  if (m === 'video/webm') return 'webm';
  if (m === 'video/quicktime') return 'mov';
  if (m === 'video/ogg') return 'ogg';
  return 'png';
}

function mimeForExt(ext: string): string {
  const lower = String(ext || '').trim().toLowerCase();
  if (lower === 'jpg' || lower === 'jpeg') return 'image/jpeg';
  if (lower === 'webp') return 'image/webp';
  if (lower === 'mp4') return 'video/mp4';
  if (lower === 'webm') return 'video/webm';
  if (lower === 'mov') return 'video/quicktime';
  if (lower === 'ogg') return 'video/ogg';
  return 'image/png';
}

// Pure-Node PNG encoder so generated placeholders are 100% valid image/png across Web & Flutter Image.network
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const rawStride = width * 4 + 1;
  const raw = Buffer.alloc(rawStride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rawStride;
    raw[rowStart] = 0; // filter type 0
    const srcStart = y * width * 4;
    raw.set(rgba.subarray(srcStart, srcStart + width * 4), rowStart + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(
  rgba: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255
) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = (y * width + x) * 4;
  if (a === 255) {
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  rgba[idx] = Math.round(rgba[idx] * inv + r * alpha);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * alpha);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * alpha);
  rgba[idx + 3] = 255;
}

function fillRect(
  rgba: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  r: number,
  g: number,
  b: number,
  a = 255
) {
  const xStart = Math.max(0, Math.floor(x0));
  const yStart = Math.max(0, Math.floor(y0));
  const xEnd = Math.min(width, Math.ceil(x0 + w));
  const yEnd = Math.min(height, Math.ceil(y0 + h));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      blendPixel(rgba, width, height, x, y, r, g, b, a);
    }
  }
}

function fillCircle(
  rgba: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  a = 255
) {
  const r2 = radius * radius;
  const xStart = Math.max(0, Math.floor(cx - radius));
  const yStart = Math.max(0, Math.floor(cy - radius));
  const xEnd = Math.min(width - 1, Math.ceil(cx + radius));
  const yEnd = Math.min(height - 1, Math.ceil(cy + radius));
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) {
        blendPixel(rgba, width, height, x, y, r, g, b, a);
      }
    }
  }
}

function pickPaletteForText(seed: string, prizeType: PrizeType): { accent: [number, number, number]; body: [number, number, number] } {
  const lower = seed.toLowerCase();
  if (prizeType === 'car' || prizeType === 'motorcycle') {
    if (lower.includes('red') || lower.includes('ferrari')) return { accent: [245, 158, 11], body: [185, 28, 28] };
    if (lower.includes('blue') || lower.includes('bmw')) return { accent: [56, 189, 248], body: [30, 64, 175] };
    if (lower.includes('white') || lower.includes('pearl')) return { accent: [245, 158, 11], body: [226, 232, 240] };
    if (lower.includes('green') || lower.includes('emerald')) return { accent: [52, 211, 153], body: [6, 95, 70] };
    return { accent: [245, 158, 11], body: [148, 163, 184] }; // silver-gold metallic
  }
  if (prizeType === 'phone') return { accent: [56, 189, 248], body: [30, 41, 59] };
  if (prizeType === 'laptop' || prizeType === 'gadget') return { accent: [167, 139, 250], body: [30, 41, 59] };
  if (prizeType === 'house' || prizeType === 'land') return { accent: [52, 211, 153], body: [6, 78, 59] };
  return { accent: [245, 158, 11], body: [217, 119, 6] };
}

export function createPlaceholderPngBuffer(prizeType: PrizeType, labelSeed = ''): Buffer {
  const width = 480;
  const height = 270;
  const rgba = new Uint8Array(width * height * 4);
  const { accent, body } = pickPaletteForText(labelSeed, prizeType);

  // Dark slate/gold studio radial backdrop
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dx = (x - width / 2) / (width / 2);
      const dy = (y - height * 0.45) / (height / 2);
      const dist = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const glow = Math.max(0, 1 - dist);
      rgba[idx] = Math.round(9 + glow * 26);
      rgba[idx + 1] = Math.round(11 + glow * 28);
      rgba[idx + 2] = Math.round(16 + glow * 34);
      rgba[idx + 3] = 255;
    }
  }

  // Showroom spotlight floor ellipse & gold top/bottom accents
  fillRect(rgba, width, height, 0, 0, width, 4, accent[0], accent[1], accent[2], 220);
  fillRect(rgba, width, height, 0, height - 4, width, 4, accent[0], accent[1], accent[2], 220);
  fillRect(rgba, width, height, 48, 206, width - 96, 3, accent[0], accent[1], accent[2], 140);

  if (prizeType === 'car') {
    const isSuv = /suv|rx|lexus|prado|gle|range|g-wagon|cayenne|highlander|rav4/i.test(labelSeed);
    // Lower chassis & cabin silhouette
    fillRect(rgba, width, height, 88, isSuv ? 132 : 140, 304, isSuv ? 46 : 38, body[0], body[1], body[2], 255);
    fillRect(rgba, width, height, 140, isSuv ? 92 : 104, isSuv ? 196 : 168, 42, body[0], body[1], body[2], 255);
    // Tinted glass windows
    fillRect(rgba, width, height, 152, isSuv ? 100 : 112, 82, 28, 15, 23, 42, 235);
    fillRect(rgba, width, height, 242, isSuv ? 100 : 112, isSuv ? 82 : 56, 28, 15, 23, 42, 235);
    // Gold beltline trim + headlights/taillights
    fillRect(rgba, width, height, 92, 148, 296, 3, accent[0], accent[1], accent[2], 210);
    fillRect(rgba, width, height, 376, 146, 16, 10, 254, 240, 138, 255);
    fillRect(rgba, width, height, 88, 146, 12, 10, 239, 68, 68, 255);
    // Wheels + alloy hubs
    fillCircle(rgba, width, height, 148, 182, 28, 15, 23, 42, 255);
    fillCircle(rgba, width, height, 148, 182, 16, 203, 213, 225, 255);
    fillCircle(rgba, width, height, 148, 182, 6, accent[0], accent[1], accent[2], 255);
    fillCircle(rgba, width, height, 332, 182, 28, 15, 23, 42, 255);
    fillCircle(rgba, width, height, 332, 182, 16, 203, 213, 225, 255);
    fillCircle(rgba, width, height, 332, 182, 6, accent[0], accent[1], accent[2], 255);
  } else if (prizeType === 'phone') {
    // Sleek flagship smartphone silhouette
    fillRect(rgba, width, height, 186, 42, 108, 186, accent[0], accent[1], accent[2], 255);
    fillRect(rgba, width, height, 192, 48, 96, 174, 15, 23, 42, 255);
    fillRect(rgba, width, height, 200, 62, 80, 142, 30, 58, 138, 220);
    fillCircle(rgba, width, height, 240, 54, 4, 148, 163, 184, 255);
  } else if (prizeType === 'gadget') {
    // Flagship laptop / console silhouette
    fillRect(rgba, width, height, 136, 58, 208, 126, accent[0], accent[1], accent[2], 255);
    fillRect(rgba, width, height, 144, 66, 192, 110, 15, 23, 42, 255);
    fillRect(rgba, width, height, 156, 78, 168, 86, 79, 70, 229, 200);
    fillRect(rgba, width, height, 114, 186, 252, 14, 148, 163, 184, 255);
  } else {
    // Trophy / Gift showcase icon
    fillRect(rgba, width, height, 188, 66, 104, 88, accent[0], accent[1], accent[2], 255);
    fillRect(rgba, width, height, 228, 154, 24, 34, accent[0], accent[1], accent[2], 255);
    fillRect(rgba, width, height, 196, 188, 88, 14, 245, 158, 11, 255);
    fillCircle(rgba, width, height, 240, 108, 26, 254, 243, 199, 230);
  }

  return encodeRgbaPng(width, height, rgba);
}

export function buildPrizeImagePrompt(prizeType: PrizeType, spec: Partial<PrizeSpec>, fallbackTitle = ''): string {
  if (prizeType === 'car') {
    const vehicleTitle = [spec.year, spec.brand, spec.model, spec.trim].filter(Boolean).join(' ') || fallbackTitle || 'Luxury Vehicle';
    const condition = spec.condition || 'Clean showroom condition';
    const details = spec.description ? ` Details: ${spec.description}.` : '';
    return `Photorealistic three-quarter front studio photograph of a ${vehicleTitle} automobile (${condition}). Sleek dark luxury automotive showroom lighting, crisp metallic paint reflections, high detail wheels and grille, clean editorial composition with zero overlaid text, watermarks, or logos.${details}`;
  }
  const itemTitle = spec.title || [spec.brand, spec.model].filter(Boolean).join(' ') || fallbackTitle || 'Premium Prize';
  const condition = spec.condition || 'Brand new';
  const specsText = spec.specs ? `, specs: ${spec.specs}` : '';
  const desc = spec.description ? ` ${spec.description}` : '';
  return `Photorealistic studio product photograph of a ${itemTitle} (${condition}${specsText}). Dramatic dark luxury pedestal lighting with warm gold rim highlights, ultra-sharp commercial product shot, zero text or watermarks.${desc}`;
}

export function extractImageIdFromUrl(url?: string | null): string | null {
  const clean = String(url || '').trim();
  if (!clean) return null;
  const m = clean.match(/\/api\/v1\/prizes\/images\/([a-zA-Z0-9_-]+)/);
  return m?.[1] || null;
}

export function collectBrokenPrizeImageIds(rows: Array<Record<string, unknown>>): Set<string> {
  const broken = new Set<string>();
  const presentChunksByImage = new Map<string, Set<number>>();

  for (const r of rows) {
    const rawId = String(r.imageid || r.id || '').trim();
    if (!rawId) continue;
    const chunkMatch = rawId.match(/^(.+)__chunk_(\d+)$/);
    if (chunkMatch) {
      const parentId = chunkMatch[1];
      const idx = Number(chunkMatch[2]);
      if (String(r.dataurl || '').length > 0) {
        if (!presentChunksByImage.has(parentId)) {
          presentChunksByImage.set(parentId, new Set());
        }
        presentChunksByImage.get(parentId)!.add(idx);
      }
    }
  }

  for (const r of rows) {
    const imgId = String(r.imageid || r.id || '').trim();
    if (!imgId || imgId.includes('__chunk_') || String(r.source || '') === 'upload_chunk') continue;
    if (Boolean(r.fallbackplaceholder) && String(r.source || '') === 'fallback_placeholder') continue;

    // If memory or disk already has the bytes, it is valid even if DB was compact
    if (memoryImageCache.has(imgId)) continue;
    let hasDiskFile = false;
    for (const ext of ['png', 'jpg', 'webp', 'mp4', 'webm', 'mov', 'ogg']) {
      if (fs.existsSync(path.join(UPLOADS_PRIZES_DIR, `${imgId}.${ext}`))) {
        hasDiskFile = true;
        break;
      }
    }
    if (hasDiskFile) continue;

    const rawDataUrl = String(r.dataurl || '');
    if (rawDataUrl.startsWith('data:image/')) continue;
    if (rawDataUrl === '__chunked__' || String(r.prompt || '').startsWith('chunked:')) {
      const m = String(r.prompt || '').match(/^chunked:(\d+):/);
      const expectedChunks = m ? Number(m[1]) : 1;
      const present = presentChunksByImage.get(imgId)?.size || 0;
      if (present >= expectedChunks && present > 0) continue;
    }

    broken.add(imgId);
  }

  return broken;
}

function extractFd53Err(
  res: { status?: number; data?: Record<string, unknown> } | null | undefined,
  fallbackMsg: string
): { code: string; status: number; message: string } {
  const status = res?.status || 502;
  const errObj = (res?.data?.error && typeof res.data.error === 'object'
    ? res.data.error
    : null) as { code?: unknown; message?: unknown } | null;
  const code = String(errObj?.code || `fd53_http_${status}`);
  const rawMsg = String(errObj?.message || res?.data?.message || fallbackMsg);
  if (code === 'ENOSPC' || rawMsg.toLowerCase().includes('enospc')) {
    return {
      code: 'fd53_storage_full',
      status: 507,
      message: 'FD53 database/storage server ran out of disk space (ENOSPC) while saving image data.',
    };
  }
  return {
    code,
    status: status >= 400 ? status : 502,
    message: rawMsg,
  };
}

async function persistPrizeImageRecord(params: {
  imageId: string;
  cardId: string | null;
  prizeType: PrizeType;
  mimeType: string;
  buffer: Buffer;
  prompt: string;
  source: PrizeImageSource;
  fallbackPlaceholder: boolean;
  createdBy: string;
}): Promise<
  | { ok: true; stored: StoredPrizeImage }
  | { ok: false; code: string; status: number; message: string }
> {
  const ext = extForMime(params.mimeType);
  let diskPath = '';
  try {
    ensureUploadsDir();
    diskPath = path.join(UPLOADS_PRIZES_DIR, `${params.imageId}.${ext}`);
    fs.writeFileSync(diskPath, params.buffer);
  } catch (err) {
    return {
      ok: false,
      code: 'disk_write_failed',
      status: 500,
      message: `Failed to write uploaded image to local storage: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }

  const cleanupUnpersisted = () => {
    memoryImageCache.delete(params.imageId);
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        fs.unlinkSync(diskPath);
      } catch {
        // ignore cleanup failure
      }
    }
  };

  const now = new Date().toISOString();
  const isVideo = String(params.mimeType || '').toLowerCase().startsWith('video/');
  // Videos larger than 2.5 MB are stored on disk only (like ad media) to respect FD53 payload limits.
  const diskOnly = isVideo && params.buffer.length > 2_500_000;
  const dataUrl = diskOnly ? '' : `data:${params.mimeType};base64,${params.buffer.toString('base64')}`;
  const stored: StoredPrizeImage = {
    imageId: params.imageId,
    cardId: params.cardId,
    prizeType: params.prizeType,
    mimeType: params.mimeType,
    buffer: params.buffer,
    prompt: params.prompt,
    source: params.source,
    fallbackPlaceholder: params.fallbackPlaceholder,
    createdBy: params.createdBy,
    createdAt: now,
  };

  const CHUNK_SIZE = 100_000;
  let storedDataUrl = dataUrl;
  let storedPrompt = params.prompt;

  if (!diskOnly && dataUrl.length > 120_000) {
    const chunks: string[] = [];
    for (let offset = 0; offset < dataUrl.length; offset += CHUNK_SIZE) {
      chunks.push(dataUrl.slice(offset, offset + CHUNK_SIZE));
    }
    storedDataUrl = '__chunked__';
    storedPrompt = `chunked:${chunks.length}:${params.prompt}`;
    for (let idx = 0; idx < chunks.length; idx++) {
      const chunkRes = await fd53InsertRow('prize_images', {
        imageid: `${params.imageId}__chunk_${idx}`,
        cardid: params.cardId || '',
        prizetype: params.prizeType,
        mimetype: params.mimeType,
        dataurl: chunks[idx],
        prompt: `${params.imageId}:${idx}`,
        source: 'upload_chunk',
        fallbackplaceholder: false,
        createdby: params.createdBy,
        createdat: now,
      }).catch((err) => ({
        ok: false,
        status: 502,
        data: { error: { code: 'fd53_unreachable', message: err instanceof Error ? err.message : String(err) } },
      }));
      if (!chunkRes?.ok) {
        cleanupUnpersisted();
        const errInfo = extractFd53Err(
          chunkRes,
          `Failed to persist image chunk ${idx + 1}/${chunks.length} to FD53 database.`
        );
        console.error('[PrizeImageService] Chunk insert failed:', params.imageId, idx, errInfo);
        return { ok: false, ...errInfo };
      }
    }
  }

  const fd53Payload = {
    imageid: params.imageId,
    cardid: params.cardId || '',
    prizetype: params.prizeType,
    mimetype: params.mimeType,
    dataurl: storedDataUrl,
    prompt: storedPrompt,
    source: params.source,
    fallbackplaceholder: params.fallbackPlaceholder,
    createdby: params.createdBy,
    createdat: now,
  };

  const ins = await fd53InsertRow('prize_images', fd53Payload).catch((err) => ({
    ok: false,
    status: 502,
    data: { error: { code: 'fd53_unreachable', message: err instanceof Error ? err.message : String(err) } },
  }));
  if (!ins?.ok) {
    cleanupUnpersisted();
    const errInfo = extractFd53Err(ins, 'Failed to save prize_images record in FD53 database.');
    console.error('[PrizeImageService] Failed to persist prize_images row on FD53:', params.imageId, errInfo);
    return { ok: false, ...errInfo };
  }

  const insData = 'data' in ins && ins.data && typeof ins.data === 'object' ? (ins.data as Record<string, unknown>).data : undefined;
  unwrapFd53Row((insData as Fd53RawRow) || {});
  memoryImageCache.set(params.imageId, stored);
  invalidateFd53TableCache('prize_images');
  return { ok: true, stored };
}

export async function uploadManualPrizeImage(params: {
  dataUrl?: string;
  remoteUrl?: string;
  cardId?: string | null;
  prizeType?: PrizeType;
  actorUserId: string;
}): Promise<{
  ok: true;
  imageId: string;
  imageUrl: string;
  mimeType: string;
  mediaType?: 'image' | 'video';
  source: 'upload';
  fallbackPlaceholder: false;
} | { ok: false; code: string; status?: number; message: string }> {
  const prizeType = params.prizeType || 'car';
  let mimeType = 'image/png';
  let buffer: Buffer;

  if (params.dataUrl && params.dataUrl.trim()) {
    const trimmed = params.dataUrl.trim();
    const match = trimmed.match(/^data:((?:image|video)\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/i);
    if (!match) {
      const mimePreview = trimmed.match(/^data:([^;,]+)/i)?.[1] || 'unknown';
      return {
        ok: false,
        code: 'invalid_media_format',
        status: 400,
        message: `Unsupported media format (${mimePreview}). Upload must be a valid image or video.`,
      };
    }
    mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return {
        ok: false,
        code: 'unsupported_image_type',
        status: 400,
        message: 'Only PNG, JPEG, and WebP prize images are supported.',
      };
    }
    buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  } else if (params.remoteUrl && params.remoteUrl.trim()) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(params.remoteUrl.trim());
    } catch {
      return { ok: false, code: 'invalid_image_url', status: 400, message: 'Image URL is malformed.' };
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { ok: false, code: 'invalid_image_url', status: 400, message: 'Image URL must use http or https.' };
    }
    try {
      const resp = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(10_000) });
      if (!resp.ok) {
        return {
          ok: false,
          code: 'image_fetch_failed',
          status: 400,
          message: `Failed to fetch remote image (HTTP ${resp.status}).`,
        };
      }
      const contentType = String(resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      mimeType = contentType === 'image/jpg' ? 'image/jpeg' : contentType;
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return {
          ok: false,
          code: 'unsupported_image_type',
          status: 400,
          message: 'Remote URL must return a PNG, JPEG, or WebP image.',
        };
      }
      buffer = Buffer.from(await resp.arrayBuffer());
    } catch (err) {
      return {
        ok: false,
        code: 'image_fetch_failed',
        status: 400,
        message: err instanceof Error ? err.message : 'Unable to fetch remote image URL.',
      };
    }
  } else {
    return {
      ok: false,
      code: 'validation_error',
      status: 400,
      message: 'Provide an image file (dataUrl) or image URL to upload.',
    };
  }

  const isVideoMime = String(mimeType || '').toLowerCase().startsWith('video/');
  const maxBytes = isVideoMime ? MAX_VIDEO_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    return {
      ok: false,
      code: 'media_too_large',
      status: 413,
      message: isVideoMime
        ? 'Prize video must be non-empty and under 15 MB.'
        : 'Prize image must be non-empty and under 5 MB.',
    };
  }

  const imageId = `img_${crypto.randomUUID()}`;
  const persisted = await persistPrizeImageRecord({
    imageId,
    cardId: params.cardId || null,
    prizeType,
    mimeType,
    buffer,
    prompt: 'manual_upload',
    source: 'upload',
    fallbackPlaceholder: false,
    createdBy: params.actorUserId,
  });

  if (!persisted.ok) {
    return {
      ok: false,
      code: persisted.code,
      status: persisted.status,
      message: persisted.message,
    };
  }

  return {
    ok: true,
    imageId,
    imageUrl: `/api/v1/prizes/images/${imageId}`,
    mimeType,
    mediaType: mimeType.startsWith('video/') ? 'video' : 'image',
    source: 'upload',
    fallbackPlaceholder: false,
  };
}

export async function generatePrizeImageFromDetails(params: {
  prizeType: PrizeType;
  prizeSpec?: Partial<PrizeSpec>;
  title?: string;
  cardId?: string | null;
  actorUserId: string;
}): Promise<
  | {
      ok: true;
      imageId: string;
      imageUrl: string;
      mimeType: string;
      source: PrizeImageSource;
      fallbackPlaceholder: boolean;
      prompt: string;
      message: string;
    }
  | { ok: false; code: string; status: number; message: string }
> {
  const prizeType = params.prizeType || 'car';
  const spec = params.prizeSpec || {};
  const prompt = buildPrizeImagePrompt(prizeType, spec, params.title || '');
  const labelSeed = [spec.year, spec.brand, spec.model, spec.trim, spec.title, params.title]
    .filter(Boolean)
    .join(' ');
  const imageId = `img_${crypto.randomUUID()}`;

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'nyvora-app',
          },
        },
      });
      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: prompt,
      });

      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          const mimeType = part.inlineData.mimeType || 'image/png';
          const buffer = Buffer.from(part.inlineData.data, 'base64');
          if (buffer.length > 0) {
            const persisted = await persistPrizeImageRecord({
              imageId,
              cardId: params.cardId || null,
              prizeType,
              mimeType,
              buffer,
              prompt,
              source: 'ai_generated',
              fallbackPlaceholder: false,
              createdBy: params.actorUserId,
            });
            if (!persisted.ok) {
              return {
                ok: false,
                code: persisted.code,
                status: persisted.status,
                message: persisted.message,
              };
            }
            return {
              ok: true,
              imageId,
              imageUrl: `/api/v1/prizes/images/${imageId}`,
              mimeType,
              source: 'ai_generated',
              fallbackPlaceholder: false,
              prompt,
              message: 'Prize image generated automatically from prize details.',
            };
          }
        }
      }
    } catch (err) {
      console.warn(
        '[PrizeImageService] Server-side AI generation fell back to placeholder:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // Safe deterministic placeholder fallback when GEMINI_API_KEY is unset or unavailable
  const fallbackBuffer = createPlaceholderPngBuffer(prizeType, labelSeed);
  const persistedFallback = await persistPrizeImageRecord({
    imageId,
    cardId: params.cardId || null,
    prizeType,
    mimeType: 'image/png',
    buffer: fallbackBuffer,
    prompt,
    source: 'fallback_placeholder',
    fallbackPlaceholder: true,
    createdBy: params.actorUserId,
  });
  if (!persistedFallback.ok) {
    return {
      ok: false,
      code: persistedFallback.code,
      status: persistedFallback.status,
      message: persistedFallback.message,
    };
  }

  return {
    ok: true,
    imageId,
    imageUrl: `/api/v1/prizes/images/${imageId}`,
    mimeType: 'image/png',
    source: 'fallback_placeholder',
    fallbackPlaceholder: true,
    prompt,
    message: apiKey
      ? 'Image model returned no image; applied styled placeholder. You can upload a custom photo anytime.'
      : 'Applied styled prize placeholder (server AI image key not enabled). You can upload a custom photo anytime.',
  };
}

export async function resolvePrizeImageBytes(imageId: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeId = imageId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) return null;

  const cached = memoryImageCache.get(safeId);
  if (cached) {
    return { buffer: cached.buffer, mimeType: cached.mimeType };
  }

  // Check disk cache
  ensureUploadsDir();
  for (const ext of ['png', 'jpg', 'webp', 'mp4', 'webm', 'mov', 'ogg']) {
    const diskPath = path.join(UPLOADS_PRIZES_DIR, `${safeId}.${ext}`);
    if (fs.existsSync(diskPath)) {
      const buffer = fs.readFileSync(diskPath);
      const mimeType = mimeForExt(ext);
      memoryImageCache.set(safeId, {
        imageId: safeId,
        cardId: null,
        prizeType: 'custom',
        mimeType,
        buffer,
        prompt: '',
        source: 'upload',
        fallbackPlaceholder: false,
        createdBy: 'cache',
        createdAt: new Date().toISOString(),
      });
      return { buffer, mimeType };
    }
  }

  // Fallback to FD53 prize_images table (use 20,000 limit so chunked rows never hide recent uploads)
  const res = await fd53ListRows('prize_images', undefined, 20000).catch(() => null);
  const row = res?.ok ? res.items.find((r) => String(r.imageid) === safeId || String(r.id) === safeId) : undefined;
  if (!row) return null;

  let rawDataUrl = String(row.dataurl || '');
  if (rawDataUrl === '__chunked__' || String(row.prompt || '').startsWith('chunked:')) {
    const chunkRows = (res?.items || [])
      .filter((r) => String(r.imageid || '').startsWith(`${safeId}__chunk_`))
      .sort((a, b) => {
        const idxA = Number(String(a.imageid || '').split('__chunk_')[1] || 0);
        const idxB = Number(String(b.imageid || '').split('__chunk_')[1] || 0);
        return idxA - idxB;
      });
    if (chunkRows.length > 0) {
      rawDataUrl = chunkRows.map((c) => String(c.dataurl || '')).join('');
    }
  }

  const match = rawDataUrl.match(/^data:((?:image|video)\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (match) {
    const mimeType = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    const diskPath = path.join(UPLOADS_PRIZES_DIR, `${safeId}.${extForMime(mimeType)}`);
    try {
      fs.writeFileSync(diskPath, buffer);
    } catch {
      // ignore disk write issue
    }
    memoryImageCache.set(safeId, {
      imageId: safeId,
      cardId: row.cardid ? String(row.cardid) : null,
      prizeType: (String(row.prizetype || 'custom') as PrizeType),
      mimeType,
      buffer,
      prompt: String(row.prompt || ''),
      source: (String(row.source || 'upload') as PrizeImageSource),
      fallbackPlaceholder: Boolean(row.fallbackplaceholder),
      createdBy: String(row.createdby || ''),
      createdAt: String(row.createdat || ''),
    });
    return { buffer, mimeType };
  }

  // Only regenerate styled placeholder if this row was explicitly created as a fallback_placeholder
  if (Boolean(row.fallbackplaceholder) && String(row.source || '') === 'fallback_placeholder') {
    const buf = createPlaceholderPngBuffer(
      (String(row.prizetype || 'car') as PrizeType),
      String(row.prompt || '')
    );
    return { buffer: buf, mimeType: 'image/png' };
  }

  return null;
}

export async function linkPrizeImagesToCard(
  cardId: string,
  imageRefs: Array<{ imageId?: string | null; imageUrl?: string | null }>,
  _bearerToken?: string
): Promise<{ linkedCount: number; failedCount: number }> {
  const safeCardId = String(cardId || '').trim();
  if (!safeCardId || !Array.isArray(imageRefs) || imageRefs.length === 0) {
    return { linkedCount: 0, failedCount: 0 };
  }

  const targetImageIds = new Set<string>();
  for (const ref of imageRefs) {
    if (ref?.imageId && String(ref.imageId).trim()) {
      targetImageIds.add(String(ref.imageId).trim());
    }
    const extracted = extractImageIdFromUrl(ref?.imageUrl);
    if (extracted) {
      targetImageIds.add(extracted);
    }
  }
  if (targetImageIds.size === 0) return { linkedCount: 0, failedCount: 0 };

  for (const imgId of targetImageIds) {
    const cached = memoryImageCache.get(imgId);
    if (cached) {
      cached.cardId = safeCardId;
    }
  }

  const listRes = await fd53ListRows('prize_images', undefined, 20000).catch(() => null);
  if (!listRes?.ok) {
    console.warn('[PrizeImageService] Unable to list prize_images while linking card:', safeCardId, listRes?.status);
    return { linkedCount: 0, failedCount: targetImageIds.size };
  }

  let linkedCount = 0;
  let failedCount = 0;
  for (const row of listRes.items) {
    const imgId = String(row.imageid || '').trim();
    if (!targetImageIds.has(imgId)) continue;
    if (String(row.cardid || '').trim() === safeCardId) {
      linkedCount++;
      continue;
    }
    const patchRes = await fd53PatchRow('prize_images', String(row.id), { cardid: safeCardId }, undefined).catch((err) => {
      console.warn('[PrizeImageService] Failed to link prize image to card:', imgId, safeCardId, err);
      return null;
    });
    if (patchRes?.ok) {
      linkedCount++;
    } else {
      failedCount++;
      console.warn('[PrizeImageService] FD53 rejected prize image card link:', imgId, safeCardId, patchRes?.status, patchRes?.data);
    }
  }
  invalidateFd53TableCache('prize_images');
  return { linkedCount, failedCount };
}

