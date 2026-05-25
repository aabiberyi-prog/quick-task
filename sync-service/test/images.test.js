import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createTestApp, tinyPngBuffer } from './helpers.js';
import { cleanupStoredFiles, readStoredFile, writeImageFile } from '../src/storage.js';

async function listFiles(path) {
  try {
    return await readdir(path, { recursive: true });
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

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

test('image upload rejects invalid base64 characters', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Image', text: '', order: 0 },
  });

  const response = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemResponse.json().id}/images`,
    headers,
    payload: {
      fileName: 'invalid.png',
      mimeType: 'image/png',
      dataBase64: `${tinyPngBuffer().toString('base64')}$`,
    },
  });

  assert.equal(response.statusCode, 400);
});

test('image upload rejects bytes that do not match declared mime type', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Image', text: '', order: 0 },
  });

  const response = await app.inject({
    method: 'POST',
    url: `/copy-items/${itemResponse.json().id}/images`,
    headers,
    payload: {
      fileName: 'wrong.jpg',
      mimeType: 'image/jpeg',
      dataBase64: tinyPngBuffer().toString('base64'),
    },
  });

  assert.equal(response.statusCode, 400);
});

test('stored file cleanup removes written image files', async (t) => {
  const imageRoot = await mkdtemp(join(tmpdir(), 'quicktask-cleanup-'));
  t.after(async () => {
    await cleanupStoredFiles(imageRoot, ['copy-assets/item/image.png']);
    await rm(imageRoot, { recursive: true, force: true });
  });

  const storagePath = await writeImageFile({
    imageRoot,
    itemId: 'item',
    imageId: 'image',
    mimeType: 'image/png',
    bytes: tinyPngBuffer(),
  });

  await cleanupStoredFiles(imageRoot, [storagePath]);
  await assert.rejects(readStoredFile(imageRoot, storagePath), { code: 'ENOENT' });
});

test('image upload cleans up written files when database insert fails', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');
  const headers = authHeaders(token);

  const itemResponse = await app.inject({
    method: 'POST',
    url: '/copy-items',
    headers,
    payload: { title: 'Image', text: '', order: 0 },
  });
  const itemId = itemResponse.json().id;

  const originalPrepare = app.db.prepare.bind(app.db);
  app.db.prepare = (sql) => {
    if (typeof sql === 'string' && sql.includes('INSERT INTO copy_images')) {
      throw new Error('forced copy_images insert failure');
    }
    return originalPrepare(sql);
  };

  let response;
  try {
    response = await app.inject({
      method: 'POST',
      url: `/copy-items/${itemId}/images`,
      headers,
      payload: {
        fileName: 'failing.png',
        mimeType: 'image/png',
        dataBase64: tinyPngBuffer().toString('base64'),
      },
    });
  } finally {
    app.db.prepare = originalPrepare;
  }

  assert.equal(response.statusCode, 500);
  assert.deepEqual(await listFiles(join(app.config.imageRoot, 'copy-assets', itemId)), []);
  assert.deepEqual(await listFiles(join(app.config.imageRoot, 'thumbnails')), []);
});
