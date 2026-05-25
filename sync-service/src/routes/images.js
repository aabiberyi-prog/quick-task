import { createHash } from 'node:crypto';
import { nanoid } from 'nanoid';
import sharp from 'sharp';
import {
  cleanupStoredFiles,
  imageExtensionForMime,
  readStoredFile,
  sanitizeFileName,
  writeImageFile,
  writeThumbnail,
} from '../storage.js';

let lastTimestamp = 0;

function nextIso(db) {
  const row = db.prepare(`
    SELECT MAX(timestamp) AS timestamp
    FROM (
      SELECT MAX(updated_at) AS timestamp FROM copy_items
      UNION ALL
      SELECT MAX(changed_at) AS timestamp FROM changes
    )
  `).get();
  const databaseTimestamp = row?.timestamp ? Date.parse(row.timestamp) : 0;
  const current = Math.max(Date.now(), databaseTimestamp || 0, lastTimestamp) + 1;
  lastTimestamp = current;
  return new Date(lastTimestamp).toISOString();
}

function isStrictBase64(value) {
  return /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value);
}

function imageFormatForMime(mimeType) {
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return 'jpeg';
  }

  return imageExtensionForMime(mimeType);
}

function toImage(row) {
  return {
    id: row.id,
    copyItemId: row.copy_item_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    sha256: row.sha256,
    storagePath: row.storage_path,
    thumbnailPath: row.thumbnail_path,
    createdAt: row.created_at,
  };
}

function getImage(app, id) {
  return app.db.prepare(`
    SELECT id, copy_item_id, file_name, mime_type, size_bytes, width, height, sha256, storage_path, thumbnail_path, created_at
    FROM copy_images
    WHERE id = ?
  `).get(id);
}

function getActiveItem(app, id) {
  return app.db.prepare('SELECT id FROM copy_items WHERE id = ? AND deleted_at IS NULL').get(id);
}

function insertChange(app, entityId, changedAt) {
  app.db.prepare(`
    INSERT INTO changes (entity_type, entity_id, action, changed_at)
    VALUES ('copy_item', ?, 'update', ?)
  `).run(entityId, changedAt);
}

export async function registerImageRoutes(app) {
  app.post('/copy-items/:id/images', { preHandler: app.authenticate }, async (request, reply) => {
    const item = getActiveItem(app, request.params.id);
    if (!item) {
      return reply.code(404).send({ error: 'Copy item not found' });
    }

    const { fileName, mimeType, dataBase64 } = request.body ?? {};
    if (!imageExtensionForMime(mimeType)) {
      return reply.code(415).send({ error: 'Unsupported image type' });
    }
    if (typeof dataBase64 !== 'string' || dataBase64.length === 0) {
      return reply.code(400).send({ error: 'dataBase64 is required' });
    }
    if (!isStrictBase64(dataBase64)) {
      return reply.code(400).send({ error: 'dataBase64 must be valid base64' });
    }

    const imageCount = app.db.prepare('SELECT COUNT(*) AS count FROM copy_images WHERE copy_item_id = ?').get(item.id).count;
    if (imageCount >= app.config.maxImagesPerItem) {
      return reply.code(400).send({ error: 'Maximum images per item exceeded' });
    }

    const bytes = Buffer.from(dataBase64, 'base64');
    if (bytes.length > app.config.maxImageBytes) {
      return reply.code(413).send({ error: 'Image too large' });
    }

    let metadata;
    try {
      metadata = await sharp(bytes).metadata();
    } catch {
      return reply.code(400).send({ error: 'Invalid image data' });
    }
    if (metadata.format !== imageFormatForMime(mimeType)) {
      return reply.code(400).send({ error: 'Image data does not match mimeType' });
    }

    const imageId = nanoid();
    const createdAt = nextIso(app.db);
    const safeFileName = sanitizeFileName(fileName);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    let storagePath;
    let thumbnailPath;
    try {
      storagePath = await writeImageFile({
        imageRoot: app.config.imageRoot,
        itemId: item.id,
        imageId,
        mimeType,
        bytes,
      });
      thumbnailPath = await writeThumbnail({ imageRoot: app.config.imageRoot, imageId, bytes });

      app.db.transaction(() => {
        app.db.prepare(`
          INSERT INTO copy_images (
            id, copy_item_id, file_name, mime_type, size_bytes, width, height, sha256, storage_path, thumbnail_path, created_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          imageId,
          item.id,
          safeFileName,
          mimeType,
          bytes.length,
          metadata.width ?? null,
          metadata.height ?? null,
          sha256,
          storagePath,
          thumbnailPath,
          createdAt,
        );
        app.db.prepare('UPDATE copy_items SET updated_at = ? WHERE id = ?').run(createdAt, item.id);
        insertChange(app, item.id, createdAt);
      })();
    } catch (error) {
      await cleanupStoredFiles(app.config.imageRoot, [storagePath, thumbnailPath]);
      throw error;
    }

    return reply.code(201).send(toImage(getImage(app, imageId)));
  });

  app.get('/images/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const image = getImage(app, request.params.id);
    if (!image) {
      return reply.code(404).send({ error: 'Image not found' });
    }

    const bytes = await readStoredFile(app.config.imageRoot, image.storage_path);
    return reply.type(image.mime_type).send(bytes);
  });

  app.get('/images/:id/thumbnail', { preHandler: app.authenticate }, async (request, reply) => {
    const image = getImage(app, request.params.id);
    if (!image?.thumbnail_path) {
      return reply.code(404).send({ error: 'Image not found' });
    }

    const bytes = await readStoredFile(app.config.imageRoot, image.thumbnail_path);
    return reply.type('image/webp').send(bytes);
  });
}
