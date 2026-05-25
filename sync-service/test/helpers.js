import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildServer } from '../src/server.js';

export async function createTestApp(overrides = {}) {
  const imageRoot = await mkdtemp(join(tmpdir(), 'quicktask-images-'));
  const app = await buildServer({
    databasePath: ':memory:',
    imageRoot,
    tokenSecret: 'test-secret-with-16-chars',
    publicBaseUrl: 'https://quicktask.example.com',
    bootstrapSecret: 'test-bootstrap-secret',
    maxImageBytes: 10 * 1024 * 1024,
    maxImagesPerItem: 20,
    ...overrides,
  });

  function authHeaders(token) {
    return { authorization: `Bearer ${token}` };
  }

  function bootstrapHeaders(secret = app.config.bootstrapSecret) {
    return { 'x-quicktask-bootstrap-secret': secret };
  }

  async function pairDevice(name, platform) {
    const codeResponse = await app.inject({
      method: 'POST',
      url: '/pairing-codes',
      headers: bootstrapHeaders(),
      payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
    });
    const { code } = codeResponse.json();

    const pairResponse = await app.inject({
      method: 'POST',
      url: '/devices/pair',
      payload: { code, deviceName: name, platform },
    });
    const { token, deviceId } = pairResponse.json();
    return { token, deviceId };
  }

  async function close() {
    await app.close();
    await rm(imageRoot, { recursive: true, force: true });
  }

  return { app, authHeaders, bootstrapHeaders, pairDevice, close };
}

export function tinyPngBuffer() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    'base64',
  );
}
