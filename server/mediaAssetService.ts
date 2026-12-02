import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fd53InsertRow, fd53ListRows } from './fd53Client.ts';

export interface StoredMediaAsset {
  assetId: string;
  userId: string;
  mimeType: string;
  buffer: Buffer;
  filename: string;
  createdAt: string;
}

const SUPPORT_MAX_BYTES = 5 * 1024 * 1024;
const AD_MAX_BYTES = 15 * 1024 * 1024;

const SUPPORT_ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const AD_ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

const SUPPORT_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'support-attachments');
const AD_MEDIA_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'ad-media');

const supportMemoryCache = new Map<string, StoredMediaAsset>();
const adMediaMemoryCache = new Map<string, StoredMediaAsset>();

function ensureDirSafe(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function normalizeMime(raw: string): string {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'image/jpg') return 'image/jpeg';
  return lower;
}

function extForMime(mimeType: string): string {
  const m = normalizeMime(mimeType);
  if (m === 'image/jpeg') return 'jpg';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/gif') return 'gif';
  if (m === 'video/mp4') return 'mp4';
  if (m === 'video/webm') return 'webm';
  return 'png';
}

function mimeForFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  return 'image/png';
}

function sanitizeAssetId(id: string): string {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function resolveSafeFileInDir(baseDir: string, filename: string): string | null {
  const cleanName = path.basename(filename);
  if (!cleanName) return null;
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    return null;
  }
  return resolved;
}

export function decodeBase64Payload(
  rawData: string,
  fallbackMime: string
): { mimeType: string; buffer: Buffer } {
  let mimeType = normalizeMime(fallbackMime);
  let base64Str = String(rawData || '').trim();
  const dataUriMatch = base64Str.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataUriMatch) {
    mimeType = normalizeMime(dataUriMatch[1]);
    base64Str = dataUriMatch[2];
  }
  const cleanB64 = base64Str.replace(/\s+/g, '');
  if (!cleanB64) {
    throw new Error('Empty media payload');
  }
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Invalid base64 media encoding');
  }
  return { mimeType, buffer };
}

export async function saveSupportAttachment(params: {
  userId: string;
  ticketId?: string | null;
  mimeType: string;
  dataBase64: string;
  filename?: string;
}): Promise<{
  attachmentId: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  filename: string;
  createdAt: string;
}> {
  const decoded = decodeBase64Payload(params.dataBase64, params.mimeType);
  if (!SUPPORT_ALLOWED_MIME.has(decoded.mimeType)) {
    throw new Error('Unsupported screenshot format. Allowed: PNG, JPEG, WebP.');
  }
  if (decoded.buffer.length > SUPPORT_MAX_BYTES) {
    throw new Error('Screenshot exceeds maximum 5 MB limit.');
  }

  const attachmentId = `att_${crypto.randomUUID().replace(/-/g, '')}`;
  const ext = extForMime(decoded.mimeType);
  const diskFilename = `${attachmentId}.${ext}`;
  const now = new Date().toISOString();
  const displayName =
    String(params.filename || `screenshot.${ext}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || diskFilename;

  ensureDirSafe(SUPPORT_UPLOAD_DIR);
  const diskPath = resolveSafeFileInDir(SUPPORT_UPLOAD_DIR, diskFilename);
  if (!diskPath) {
    throw new Error('Invalid attachment path');
  }
  fs.writeFileSync(diskPath, decoded.buffer);

  const asset: StoredMediaAsset = {
    assetId: attachmentId,
    userId: params.userId,
    mimeType: decoded.mimeType,
    buffer: decoded.buffer,
    filename: displayName,
    createdAt: now,
  };
  supportMemoryCache.set(attachmentId, asset);

  const dataUrl = `data:${decoded.mimeType};base64,${decoded.buffer.toString('base64')}`;
  await fd53InsertRow('support_attachments', {
    attachmentid: attachmentId,
    ticketid: params.ticketId || '',
    userid: params.userId,
    filename: displayName,
    mimetype: decoded.mimeType,
    sizebytes: decoded.buffer.length,
    dataurl: dataUrl,
    createdat: now,
  }).catch(() => {});

  return {
    attachmentId,
    url: `/api/v1/support/attachments/${attachmentId}`,
    mimeType: decoded.mimeType,
    sizeBytes: decoded.buffer.length,
    filename: displayName,
    createdAt: now,
  };
}

export async function loadSupportAttachment(
  rawAttachmentId: string
): Promise<StoredMediaAsset | null> {
  const safeId = sanitizeAssetId(rawAttachmentId);
  if (!safeId) return null;

  const cached = supportMemoryCache.get(safeId);
  if (cached) return cached;

  ensureDirSafe(SUPPORT_UPLOAD_DIR);
  for (const ext of ['png', 'jpg', 'webp']) {
    const p = resolveSafeFileInDir(SUPPORT_UPLOAD_DIR, `${safeId}.${ext}`);
    if (p && fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      const asset: StoredMediaAsset = {
        assetId: safeId,
        userId: '',
        mimeType: mimeForFilename(p),
        buffer: buf,
        filename: `${safeId}.${ext}`,
        createdAt: new Date().toISOString(),
      };
      supportMemoryCache.set(safeId, asset);
      return asset;
    }
  }

  const fdRes = await fd53ListRows('support_attachments', undefined, 200).catch(() => null);
  if (fdRes?.ok) {
    const row = fdRes.items.find(
      (r) => String(r.attachmentid || r.id) === safeId
    );
    if (row && typeof row.dataurl === 'string' && row.dataurl.startsWith('data:')) {
      try {
        const decoded = decodeBase64Payload(row.dataurl, String(row.mimetype || 'image/png'));
        const asset: StoredMediaAsset = {
          assetId: safeId,
          userId: String(row.userid || ''),
          mimeType: decoded.mimeType,
          buffer: decoded.buffer,
          filename: String(row.filename || `${safeId}.png`),
          createdAt: String(row.createdat || new Date().toISOString()),
        };
        supportMemoryCache.set(safeId, asset);
        return asset;
      } catch {
        return null;
      }
    }
  }

  return null;
}

export async function saveAdMedia(params: {
  userId: string;
  mimeType: string;
  dataBase64: string;
  filename?: string;
}): Promise<{
  mediaId: string;
  url: string;
  mimeType: string;
  mediaKind: 'image' | 'video';
  sizeBytes: number;
  filename: string;
  createdAt: string;
}> {
  const decoded = decodeBase64Payload(params.dataBase64, params.mimeType);
  if (!AD_ALLOWED_MIME.has(decoded.mimeType)) {
    throw new Error('Unsupported ad creative format. Allowed: PNG, JPEG, WebP, GIF, MP4, WebM.');
  }
  if (decoded.buffer.length > AD_MAX_BYTES) {
    throw new Error('Ad creative exceeds maximum 15 MB limit.');
  }

  const mediaId = `adm_${crypto.randomUUID().replace(/-/g, '')}`;
  const ext = extForMime(decoded.mimeType);
  const diskFilename = `${mediaId}.${ext}`;
  const now = new Date().toISOString();
  const displayName =
    String(params.filename || `creative.${ext}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || diskFilename;

  ensureDirSafe(AD_MEDIA_UPLOAD_DIR);
  const diskPath = resolveSafeFileInDir(AD_MEDIA_UPLOAD_DIR, diskFilename);
  if (!diskPath) {
    throw new Error('Invalid ad media path');
  }
  fs.writeFileSync(diskPath, decoded.buffer);

  const asset: StoredMediaAsset = {
    assetId: mediaId,
    userId: params.userId,
    mimeType: decoded.mimeType,
    buffer: decoded.buffer,
    filename: displayName,
    createdAt: now,
  };
  adMediaMemoryCache.set(mediaId, asset);

  // Only inline dataurl to FD53 when <= 2.5MB to respect document payload limits; larger videos stream cleanly from disk
  const dataUrl =
    decoded.buffer.length <= 2_500_000
      ? `data:${decoded.mimeType};base64,${decoded.buffer.toString('base64')}`
      : '';

  await fd53InsertRow('ad_media', {
    mediaid: mediaId,
    userid: params.userId,
    filename: displayName,
    mimetype: decoded.mimeType,
    sizebytes: decoded.buffer.length,
    dataurl: dataUrl,
    createdat: now,
  }).catch(() => {});

  return {
    mediaId,
    url: `/api/v1/ads/media/${mediaId}`,
    mimeType: decoded.mimeType,
    mediaKind: decoded.mimeType.startsWith('video/') ? 'video' : 'image',
    sizeBytes: decoded.buffer.length,
    filename: displayName,
    createdAt: now,
  };
}

export async function loadAdMedia(rawMediaId: string): Promise<StoredMediaAsset | null> {
  const safeId = sanitizeAssetId(rawMediaId);
  if (!safeId) return null;

  const cached = adMediaMemoryCache.get(safeId);
  if (cached) return cached;

  ensureDirSafe(AD_MEDIA_UPLOAD_DIR);
  for (const ext of ['mp4', 'webm', 'png', 'jpg', 'webp', 'gif']) {
    const p = resolveSafeFileInDir(AD_MEDIA_UPLOAD_DIR, `${safeId}.${ext}`);
    if (p && fs.existsSync(p)) {
      const buf = fs.readFileSync(p);
      const asset: StoredMediaAsset = {
        assetId: safeId,
        userId: '',
        mimeType: mimeForFilename(p),
        buffer: buf,
        filename: `${safeId}.${ext}`,
        createdAt: new Date().toISOString(),
      };
      adMediaMemoryCache.set(safeId, asset);
      return asset;
    }
  }

  const fdRes = await fd53ListRows('ad_media', undefined, 200).catch(() => null);
  if (fdRes?.ok) {
    const row = fdRes.items.find((r) => String(r.mediaid || r.id) === safeId);
    if (row && typeof row.dataurl === 'string' && row.dataurl.startsWith('data:')) {
      try {
        const decoded = decodeBase64Payload(row.dataurl, String(row.mimetype || 'image/png'));
        const asset: StoredMediaAsset = {
          assetId: safeId,
          userId: String(row.userid || ''),
          mimeType: decoded.mimeType,
          buffer: decoded.buffer,
          filename: String(row.filename || `${safeId}.png`),
          createdAt: String(row.createdat || new Date().toISOString()),
        };
        adMediaMemoryCache.set(safeId, asset);
        return asset;
      } catch {
        return null;
      }
    }
  }

  return null;
}
