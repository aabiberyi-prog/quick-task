import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from './helpers.js';

test('pairing code can be exchanged once for a device token', async (t) => {
  const { app, authHeaders, bootstrapHeaders, close } = await createTestApp();
  t.after(close);

  const codeResponse = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    headers: bootstrapHeaders(),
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

});

test('pairing code creation rejects unauthenticated requests', async (t) => {
  const { app, close } = await createTestApp();
  t.after(close);

  const response = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });

  assert.equal(response.statusCode, 401);
});

test('pairing code creation allows bootstrap secret', async (t) => {
  const { app, bootstrapHeaders, close } = await createTestApp();
  t.after(close);

  const response = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    headers: bootstrapHeaders(),
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });

  assert.equal(response.statusCode, 201);
  assert.match(response.json().code, /^[A-Z0-9]{8}$/);
});

test('pairing code creation allows paired device token', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
  const { token } = await pairDevice('Windows QuickTask', 'windows');

  const response = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    headers: authHeaders(token),
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });

  assert.equal(response.statusCode, 201);
  assert.match(response.json().code, /^[A-Z0-9]{8}$/);
});

test('revoked device token is rejected', async (t) => {
  const { app, pairDevice, authHeaders, close } = await createTestApp();
  t.after(close);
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

});

test('pairing code creation rejects invalid platform', async (t) => {
  const { app, bootstrapHeaders, close } = await createTestApp();
  t.after(close);

  const response = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    headers: bootstrapHeaders(),
    payload: { deviceName: 'Windows QuickTask', platform: 'bad_platform' },
  });

  assert.equal(response.statusCode, 400);
});

test('device pairing rejects invalid platform', async (t) => {
  const { app, bootstrapHeaders, close } = await createTestApp();
  t.after(close);

  const codeResponse = await app.inject({
    method: 'POST',
    url: '/pairing-codes',
    headers: bootstrapHeaders(),
    payload: { deviceName: 'Windows QuickTask', platform: 'windows' },
  });
  const { code } = codeResponse.json();

  const response = await app.inject({
    method: 'POST',
    url: '/devices/pair',
    payload: { code, deviceName: 'iPhone', platform: 'bad_platform' },
  });

  assert.equal(response.statusCode, 400);
});
