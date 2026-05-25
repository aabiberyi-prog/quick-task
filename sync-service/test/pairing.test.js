import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

test('pairing code can be exchanged once for a device token', async () => {
  const { app, authHeaders, close } = await createTestApp();

  const codeResponse = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });
  assert.equal(codeResponse.statusCode, 201);
  const { code } = codeResponse.json();

  const pairResponse = await app.inject({
    method: 'POST',
    url: '/devices/pair',
    payload: { code, deviceName: 'iPhone', platform: 'ios_app' },
  });
  assert.equal(pairResponse.statusCode, 201);
  assert.match(pairResponse.json().token, /^qt_/);

  const secondPair = await app.inject({
    method: 'POST',
    url: '/devices/pair',
    payload: { code, deviceName: 'iPhone duplicate', platform: 'ios_app' },
  });
  assert.equal(secondPair.statusCode, 410);

  const listResponse = await app.inject({
    method: 'GET',
    url: '/devices',
    headers: authHeaders(pairResponse.json().token),
  });
  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.json().devices.length, 1);

  await close();
});

test('revoked device token is rejected', async () => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  const { token, deviceId } = await pairDevice('iPhone', 'ios_app');

  const revoke = await app.inject({
    method: 'DELETE',
    url: `/devices/${deviceId}`,
    headers: authHeaders(token),
  });
  assert.equal(revoke.statusCode, 204);

  const denied = await app.inject({
    method: 'GET',
    url: '/devices',
    headers: authHeaders(token),
  });
  assert.equal(denied.statusCode, 401);

  await close();
});
