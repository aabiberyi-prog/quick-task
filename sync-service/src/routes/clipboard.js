import { nowIso } from '../db.js';

function toClipboard(row) {
  return {
    id: row.id,
    sourceDeviceId: row.source_device_id,
    kind: row.kind,
    text: row.text,
    imageId: row.image_id,
    updatedAt: row.updated_at,
  };
}

function getLatest(app) {
  return app.db.prepare(`
    SELECT id, source_device_id, kind, text, image_id, updated_at
    FROM latest_clipboard
    WHERE id = 'shared'
  `).get();
}

function imageExists(app, imageId) {
  return Boolean(app.db.prepare('SELECT id FROM copy_images WHERE id = ?').get(imageId));
}

export async function registerClipboardRoutes(app) {
  app.get('/clipboard/latest', { preHandler: app.authenticate }, async (_request, reply) => {
    const latest = getLatest(app);
    if (!latest) {
      return reply.code(404).send({ error: 'Clipboard is empty' });
    }

    return toClipboard(latest);
  });

  app.put('/clipboard/latest', { preHandler: app.authenticate }, async (request, reply) => {
    const { kind } = request.body ?? {};
    if (kind !== 'text' && kind !== 'image') {
      return reply.code(400).send({ error: 'Invalid clipboard kind' });
    }

    let text = null;
    let imageId = null;
    if (kind === 'text') {
      if (typeof request.body?.text !== 'string') {
        return reply.code(400).send({ error: 'text is required' });
      }
      text = request.body.text;
    } else {
      if (typeof request.body?.imageId !== 'string' || request.body.imageId.length === 0) {
        return reply.code(400).send({ error: 'imageId is required' });
      }
      if (!imageExists(app, request.body.imageId)) {
        return reply.code(404).send({ error: 'Image not found' });
      }
      imageId = request.body.imageId;
    }

    const updatedAt = nowIso();
    app.db.prepare(`
      INSERT INTO latest_clipboard (id, source_device_id, kind, text, image_id, updated_at)
      VALUES ('shared', ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        source_device_id = excluded.source_device_id,
        kind = excluded.kind,
        text = excluded.text,
        image_id = excluded.image_id,
        updated_at = excluded.updated_at
    `).run(request.device.id, kind, text, imageId, updatedAt);

    return toClipboard(getLatest(app));
  });
}
