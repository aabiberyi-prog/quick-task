import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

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
