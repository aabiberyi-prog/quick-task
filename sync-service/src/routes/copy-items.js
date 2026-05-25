import { nanoid } from 'nanoid';

let lastTimestamp = 0;

function nowIso() {
  const current = Date.now();
  lastTimestamp = Math.max(current, lastTimestamp + 1);
  return new Date(lastTimestamp).toISOString();
}

function toCopyItem(row) {
  return {
    id: row.id,
    title: row.title,
    text: row.text,
    order: row.order_value,
    images: [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    lastUsedAt: row.last_used_at,
  };
}

function toChange(row) {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    changedAt: row.changed_at,
  };
}

function insertChange(app, entityId, action, changedAt) {
  app.db.prepare(`
    INSERT INTO changes (entity_type, entity_id, action, changed_at)
    VALUES ('copy_item', ?, ?, ?)
  `).run(entityId, action, changedAt);
}

function validateTitle(title) {
  if (typeof title !== 'string') {
    return null;
  }

  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getActiveItem(app, id) {
  return app.db.prepare(`
    SELECT id, title, text, order_value, created_at, updated_at, deleted_at, last_used_at
    FROM copy_items
    WHERE id = ? AND deleted_at IS NULL
  `).get(id);
}

export async function registerCopyItemRoutes(app) {
  app.get('/copy-items', { preHandler: app.authenticate }, async () => {
    const items = app.db.prepare(`
      SELECT id, title, text, order_value, created_at, updated_at, deleted_at, last_used_at
      FROM copy_items
      WHERE deleted_at IS NULL
      ORDER BY order_value ASC, created_at ASC
    `).all();

    return { items: items.map(toCopyItem), nextCursor: null };
  });

  app.get('/copy-items/search', { preHandler: app.authenticate }, async (request) => {
    const query = typeof request.query.q === 'string' ? request.query.q : '';
    const pattern = `%${query}%`;
    const items = app.db.prepare(`
      SELECT id, title, text, order_value, created_at, updated_at, deleted_at, last_used_at
      FROM copy_items
      WHERE deleted_at IS NULL AND (title LIKE ? OR text LIKE ?)
      ORDER BY order_value ASC, created_at ASC
      LIMIT 50
    `).all(pattern, pattern);

    return { items: items.map(toCopyItem), nextCursor: null };
  });

  app.post('/copy-items', { preHandler: app.authenticate }, async (request, reply) => {
    const title = validateTitle(request.body?.title);
    if (!title) {
      return reply.code(400).send({ error: 'title is required' });
    }

    const id = nanoid();
    const text = typeof request.body?.text === 'string' ? request.body.text : '';
    const order = Number.isInteger(request.body?.order) ? request.body.order : 0;
    const createdAt = nowIso();

    app.db.transaction(() => {
      app.db.prepare(`
        INSERT INTO copy_items (id, title, text, order_value, created_at, updated_at, deleted_at, last_used_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)
      `).run(id, title, text, order, createdAt, createdAt);
      insertChange(app, id, 'create', createdAt);
    })();

    return reply.code(201).send(toCopyItem(getActiveItem(app, id)));
  });

  app.patch('/copy-items/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const existing = getActiveItem(app, request.params.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Copy item not found' });
    }

    let title = existing.title;
    if (Object.hasOwn(request.body ?? {}, 'title')) {
      const validatedTitle = validateTitle(request.body.title);
      if (!validatedTitle) {
        return reply.code(400).send({ error: 'title is required' });
      }
      title = validatedTitle;
    }

    const text = typeof request.body?.text === 'string' ? request.body.text : existing.text;
    const updatedAt = nowIso();

    app.db.transaction(() => {
      app.db.prepare(`
        UPDATE copy_items
        SET title = ?, text = ?, updated_at = ?
        WHERE id = ? AND deleted_at IS NULL
      `).run(title, text, updatedAt, request.params.id);
      insertChange(app, request.params.id, 'update', updatedAt);
    })();

    return toCopyItem(getActiveItem(app, request.params.id));
  });

  app.delete('/copy-items/:id', { preHandler: app.authenticate }, async (request, reply) => {
    const existing = getActiveItem(app, request.params.id);
    if (!existing) {
      return reply.code(404).send({ error: 'Copy item not found' });
    }

    const deletedAt = nowIso();
    app.db.transaction(() => {
      app.db.prepare(`
        UPDATE copy_items
        SET deleted_at = ?, updated_at = ?
        WHERE id = ? AND deleted_at IS NULL
      `).run(deletedAt, deletedAt, request.params.id);
      insertChange(app, request.params.id, 'delete', deletedAt);
    })();

    return reply.code(204).send();
  });

  app.post('/copy-items/reorder', { preHandler: app.authenticate }, async (request, reply) => {
    if (!Array.isArray(request.body?.ids)) {
      return reply.code(400).send({ error: 'ids is required' });
    }

    const ids = request.body.ids;
    if (ids.some((id) => typeof id !== 'string')) {
      return reply.code(400).send({ error: 'ids must be strings' });
    }

    const currentIds = app.db.prepare(`
      SELECT id
      FROM copy_items
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `).all().map((item) => item.id);

    const requestedIds = [...ids].sort();
    if (requestedIds.length !== currentIds.length || requestedIds.some((id, index) => id !== currentIds[index])) {
      return reply.code(400).send({ error: 'ids must match current copy items' });
    }

    const updatedAt = nowIso();
    app.db.transaction(() => {
      const update = app.db.prepare('UPDATE copy_items SET order_value = ?, updated_at = ? WHERE id = ?');
      ids.forEach((id, index) => {
        update.run(index, updatedAt, id);
        insertChange(app, id, 'update', updatedAt);
      });
    })();

    return reply.code(204).send();
  });

  app.get('/sync/changes', { preHandler: app.authenticate }, async (request) => {
    const since = request.query.since;
    const hasSince = typeof since === 'string' && since.length > 0;
    let changes;

    if (!hasSince) {
      changes = app.db.prepare(`
        SELECT id, entity_type, entity_id, action, changed_at
        FROM changes
        ORDER BY id ASC
      `).all();
    } else if (/^\d+$/.test(since)) {
      changes = app.db.prepare(`
        SELECT id, entity_type, entity_id, action, changed_at
        FROM changes
        WHERE id > ?
        ORDER BY id ASC
      `).all(Number(since));
    } else {
      changes = app.db.prepare(`
        SELECT id, entity_type, entity_id, action, changed_at
        FROM changes
        WHERE changed_at > ?
        ORDER BY id ASC
      `).all(since);
    }

    return { changes: changes.map(toChange) };
  });
}
