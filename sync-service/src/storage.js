import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import sharp from 'sharp';

const mimeExtensions = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

export function sanitizeFileName(fileName) {
  if (typeof fileName !== 'string') {
    return 'image';
  }

  const name = basename(fileName).replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '');
  return name || 'image';
}

export function imageExtensionForMime(mimeType) {
  return mimeExtensions.get(mimeType) ?? null;
}

export async function writeImageFile({ imageRoot, itemId, imageId, mimeType, bytes }) {
  const extension = imageExtensionForMime(mimeType);
  if (!extension) {
    throw new Error('Unsupported image MIME type');
  }

  const relativePath = join('copy-assets', itemId, `${imageId}.${extension}`);
  const filePath = join(imageRoot, relativePath);
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, bytes);
  return relativePath;
}

export async function writeThumbnail({ imageRoot, imageId, bytes }) {
  const relativePath = join('thumbnails', `${imageId}.webp`);
  const filePath = join(imageRoot, relativePath);
  const thumbnail = await sharp(bytes)
    .rotate()
    .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
    .webp()
    .toBuffer();

  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, thumbnail);
  return relativePath;
}

export async function readStoredFile(imageRoot, relativePath) {
  const root = resolve(imageRoot);
  const filePath = resolve(imageRoot, relativePath);
  const pathWithinRoot = relative(root, filePath);
  if (pathWithinRoot.startsWith('..') || isAbsolute(pathWithinRoot)) {
    throw new Error('Invalid storage path');
  }

  return readFile(filePath);
}

export async function cleanupStoredFiles(imageRoot, relativePaths) {
  await Promise.all(
    relativePaths.filter(Boolean).map(async (relativePath) => {
      const root = resolve(imageRoot);
      const filePath = resolve(imageRoot, relativePath);
      const pathWithinRoot = relative(root, filePath);
      if (pathWithinRoot.startsWith('..') || isAbsolute(pathWithinRoot)) {
        return;
      }

      await rm(filePath, { force: true });
    }),
  );
}
