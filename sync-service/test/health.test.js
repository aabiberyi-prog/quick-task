import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.js';

test('GET /health returns ok', async () => {
  const app = await buildServer({
    databasePath: ':memory:',
    imageRoot: new URL('./tmp-images/', import.meta.url).pathname,
    tokenSecret: 'test-secret',
    publicBaseUrl: 'https://quicktask.example.com',
  });

  const response = await app.inject({ method: 'GET', url: '/health' });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ok: true });
  await app.close();
});
