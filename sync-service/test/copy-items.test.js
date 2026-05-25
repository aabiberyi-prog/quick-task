import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, tinyPngBuffer } from './helpers.js';

test('copy items can be created, searched, updated, reordered, and soft deleted', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '售后话术', text: '请提供订单号', order: 10 },
  });
  assert.equal(created.statusCode, 201);
  const item = created.json();
  assert.equal(item.title, '售后话术');

  const search = await app.inject({ method: 'GET', url: '/copy-items/search?q=订单', headers });
  assert.equal(search.statusCode, 200);
  assert.equal(search.json().items[0].id, item.id);

  const patched = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${item.id}`,
    headers,
    payload: { title: '售后话术更新', text: '请提供订单号和手机号' },
  });
  assert.equal(patched.statusCode, 200);
  assert.equal(patched.json().title, '售后话术更新');

  const reorder = await app.inject({
    method: 'POST',
    url: '/copy-items/reorder',
    headers,
    payload: { ids: [item.id] },
  });
  assert.equal(reorder.statusCode, 204);

  const deleted = await app.inject({ method: 'DELETE', url: `/copy-items/${item.id}`, headers });
  assert.equal(deleted.statusCode, 204);

  const list = await app.inject({ method: 'GET', url: '/copy-items', headers });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().items.length, 0);
});

test('last write wins by server accepted updatedAt', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '价格', text: '当前价格以页面为准', order: 0 },
  });
  const id = created.json().id;

  const first = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${id}`,
    headers,
    payload: { title: '价格 A', text: 'A' },
  });
  const second = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${id}`,
    headers,
    payload: { title: '价格 B', text: 'B' },
  });

  assert.notEqual(first.json().updatedAt, second.json().updatedAt);
  assert.equal(second.json().title, '价格 B');
});

test('copy item list and search responses include image metadata', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);
  const bytes = tinyPngBuffer();

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Image reply', text: 'Send product photo', order: 0 },
  });
  assert.equal(created.statusCode, 201);

  const upload = await app.inject({
    method: 'POST',
    url: `/copy-items/${created.json().id}/images`,
    headers,
    payload: {
      fileName: 'one.png',
      mimeType: 'image/png',
      dataBase64: bytes.toString('base64'),
    },
  });
  assert.equal(upload.statusCode, 201);

  const list = await app.inject({ method: 'GET', url: '/copy-items', headers });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().items[0].images.length, 1);
  assert.equal(list.json().items[0].images[0].id, upload.json().id);

  const search = await app.inject({ method: 'GET', url: '/copy-items/search?q=product', headers });
  assert.equal(search.statusCode, 200);
  assert.equal(search.json().items[0].images.length, 1);
  assert.equal(search.json().items[0].images[0].id, upload.json().id);
});

test('copy items reorder rejects missing duplicate and extra ids', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const first = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'First', text: 'A', order: 0 },
  });
  const second = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Second', text: 'B', order: 1 },
  });
  const firstId = first.json().id;
  const secondId = second.json().id;

  const missingBody = await app.inject({ method: 'POST', url: '/copy-items/reorder', headers });
  assert.equal(missingBody.statusCode, 400);

  const duplicate = await app.inject({
    method: 'POST',
    url: '/copy-items/reorder',
    headers,
    payload: { ids: [firstId, firstId] },
  });
  assert.equal(duplicate.statusCode, 400);

  const extra = await app.inject({
    method: 'POST',
    url: '/copy-items/reorder',
    headers,
    payload: { ids: [firstId, secondId, 'missing-id'] },
  });
  assert.equal(extra.statusCode, 400);
});

test('copy items changes feed uses id cursor and rejects invalid since', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const first = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'First', text: 'A', order: 0 },
  });
  const second = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Second', text: 'B', order: 1 },
  });

  const beforeReorder = await app.inject({ method: 'GET', url: '/sync/changes', headers });
  assert.equal(beforeReorder.statusCode, 200);
  const cursor = beforeReorder.json().changes.at(-1).id;

  const reorder = await app.inject({
    method: 'POST',
    url: '/copy-items/reorder',
    headers,
    payload: { ids: [second.json().id, first.json().id] },
  });
  assert.equal(reorder.statusCode, 204);

  const changes = await app.inject({ method: 'GET', url: `/sync/changes?since=${cursor}`, headers });
  assert.equal(changes.statusCode, 200);
  assert.equal(changes.json().changes.length, 2);
  assert.deepEqual(
    changes.json().changes.map((change) => change.entityId).sort(),
    [first.json().id, second.json().id].sort(),
  );
  for (const change of changes.json().changes) {
    assert.equal(typeof change.id, 'number');
    assert.equal(change.entityType, 'copy_item');
    assert.equal(change.action, 'update');
    assert.equal(typeof change.changedAt, 'string');
  }

  const invalidSince = await app.inject({ method: 'GET', url: '/sync/changes?since=abc', headers });
  assert.equal(invalidSince.statusCode, 400);
});

test('copy items patch and delete validate missing items and empty titles', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Title', text: 'Text', order: 0 },
  });

  const missingPatch = await app.inject({
    method: 'PATCH',
    url: '/copy-items/missing-id',
    headers,
    payload: { title: 'Updated' },
  });
  assert.equal(missingPatch.statusCode, 404);

  const emptyTitle = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${created.json().id}`,
    headers,
    payload: { title: '   ' },
  });
  assert.equal(emptyTitle.statusCode, 400);

  const missingDelete = await app.inject({ method: 'DELETE', url: '/copy-items/missing-id', headers });
  assert.equal(missingDelete.statusCode, 404);
});

test('copy items updatedAt advances beyond existing database timestamps', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('iPhone', 'ios_app');
  const headers = authHeaders(token);

  const created = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Title', text: 'Text', order: 0 },
  });
  const id = created.json().id;
  const future = '2999-01-01T00:00:00.000Z';
  app.db.prepare('UPDATE copy_items SET updated_at = ? WHERE id = ?').run(future, id);
  app.db.prepare(`
    INSERT INTO changes (entity_type, entity_id, action, changed_at)
    VALUES ('copy_item', ?, 'update', ?)
  `).run(id, future);

  const patched = await app.inject({
    method: 'PATCH',
    url: `/copy-items/${id}`,
    headers,
    payload: { title: 'Updated' },
  });

  assert.equal(patched.statusCode, 200);
  assert.ok(Date.parse(patched.json().updatedAt) > Date.parse(future));
});
