import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, tinyPngBuffer } from './helpers.js';

test('image upload rejects files over the configured size limit', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp({ maxImageBytes: 4 });
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '图片', text: '', order: 0 },
  });
  const itemId = itemResponse.json().id;

  const response = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemId}/images`,
    headers: { ...headers, 'content-type': 'application/json' },
    payload: {
      fileName: 'too-large.png',
      mimeType: 'image/png',
      dataBase64: tinyPngBuffer().toString('base64'),
    },
  });

  assert.equal(response.statusCode, 413);
});

test('image upload stores original bytes and downloads with content type', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);
  const bytes = tinyPngBuffer();

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: '图片', text: '', order: 0 },
  });

  const upload = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemResponse.json().id}/images`,
    headers,
    payload: {
      fileName: 'one.png',
      mimeType: 'image/png',
      dataBase64: bytes.toString('base64'),
    },
  });

  assert.equal(upload.statusCode, 201);
  assert.equal(upload.json().mimeType, 'image/png');
  assert.equal(upload.json().sizeBytes, bytes.length);

  const download = await app.inject({
    method: 'GET',
    url: `/images/${upload.json().id}`,
    headers,
  });

  assert.equal(download.statusCode, 200);
  assert.equal(download.headers['content-type'], 'image/png');
  assert.deepEqual(download.rawPayload, bytes);
});
