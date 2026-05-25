import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, tinyPngBuffer } from './helpers.js';

test('latest clipboard stores only the latest text value', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const first = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'text', text: '第一条' },
  });
  assert.equal(first.statusCode, 200);

  const second = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'text', text: '第二条' },
  });
  assert.equal(second.statusCode, 200);

  const latest = await app.inject({ method: 'GET', url: '/clipboard/latest', headers });
  assert.equal(latest.statusCode, 200);
  assert.equal(latest.json().text, '第二条');
});

test('latest clipboard image stores valid image id and rejects missing image id', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '图片', text: '', order: 0 },
  });

  const imageResponse = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemResponse.json().id}/images`,
    headers,
    payload: {
      fileName: 'one.png',
      mimeType: 'image/png',
      dataBase64: tinyPngBuffer().toString('base64'),
    },
  });
  assert.equal(imageResponse.statusCode, 201);

  const missing = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'image', imageId: 'missing-image' },
  });
  assert.equal(missing.statusCode, 404);

  const stored = await app.inject({
    method: 'PUT',
    url: '/clipboard/latest',
    headers,
    payload: { kind: 'image', imageId: imageResponse.json().id },
  });
  assert.equal(stored.statusCode, 200);
  assert.equal(stored.json().kind, 'image');
  assert.equal(stored.json().imageId, imageResponse.json().id);
});
