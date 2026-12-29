import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
export const MAX_FILE_SIZE_BYTES = Math.max(1, Number(process.env.MAX_UPLOAD_SIZE_MB || 5)) * 1024 * 1024;

/**
 * Verifies file content magic bytes match the declared MIME type.
 */
export const verifyMagicBytes = (buffer: Buffer, mimeType: string): boolean => {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    // %PDF
    return buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46;
  }
  if (mimeType === 'image/jpeg') {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    // 89 50 4E 47
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  return false;
};

export const getExtensionForMime = (mimeType: string): string => {
  switch (mimeType) {
    case 'application/pdf':
      return '.pdf';
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    default:
      return '.bin';
  }
};

export const computeSha256 = (buffer: Buffer): string => {
  return crypto.createHash('sha256').update(buffer).digest('hex');
};

const getStorageRoot = (): string => {
  const dir = process.env.STORAGE_LOCAL_DIR || path.join(process.cwd(), 'private_uploads');
  const resolved = path.resolve(dir);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
};

/**
 * Resolves a stored object key safely inside the private storage root (prevents path traversal).
 */
const resolveSafePath = (objectKey: string): string => {
  const root = getStorageRoot();
  const sanitizedKey = path.basename(objectKey);
  const fullPath = path.resolve(root, sanitizedKey);
  if (!fullPath.startsWith(root + path.sep)) {
    throw new Error('Invalid storage object path');
  }
  return fullPath;
};

export interface StoredObject {
  storageProvider: string;
  objectKey: string;
  storageUri: string;
  checksum: string;
  sizeBytes: number;
}

export const savePrivateObject = async (buffer: Buffer, mimeType: string): Promise<StoredObject> => {
  const ext = getExtensionForMime(mimeType);
  const objectKey = `${uuidv4()}${ext}`;
  const fullPath = resolveSafePath(objectKey);
  await fs.promises.writeFile(fullPath, buffer);

  return {
    storageProvider: process.env.STORAGE_PROVIDER || 'LOCAL_PRIVATE',
    objectKey,
    storageUri: `private://vault/${objectKey}`,
    checksum: computeSha256(buffer),
    sizeBytes: buffer.length
  };
};

export const readPrivateObject = async (storageUri: string): Promise<Buffer> => {
  if (!storageUri.startsWith('private://vault/')) {
    throw new Error('Object is not stored in the private local vault');
  }
  const objectKey = storageUri.replace('private://vault/', '');
  const fullPath = resolveSafePath(objectKey);
  return fs.promises.readFile(fullPath);
};

export const deletePrivateObject = async (storageUri: string): Promise<void> => {
  if (!storageUri.startsWith('private://vault/')) return;
  const objectKey = storageUri.replace('private://vault/', '');
  const fullPath = resolveSafePath(objectKey);
  try {
    await fs.promises.unlink(fullPath);
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
  }
};
