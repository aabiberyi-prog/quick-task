import { nanoid } from 'nanoid';
import { createToken, hashToken } from '../auth.js';
import { nowIso } from '../db.js';

const allowedPlatforms = new Set(['windows', 'ios_app', 'ios_keyboard']);

export async function registerDeviceRoutes(app) {
  app.post('/devices/pair', async (request, reply) => {
    const { code, deviceName, platform } = request.body ?? {};
    if (!code || !deviceName || !platform) {
      return reply.code(400).send({ error: 'code, deviceName and platform are required' });
    }
    if (!allowedPlatforms.has(platform)) {
      return reply.code(400).send({ error: 'Invalid platform' });
    }

    const pairingCode = app.db.prepare('SELECT code, expires_at, used_at FROM pairing_codes WHERE code = ?').get(code);
    if (!pairingCode || pairingCode.used_at || pairingCode.expires_at <= nowIso()) {
      return reply.code(410).send({ error: 'Pairing code expired or already used' });
    }

    const deviceId = nanoid();
    const token = createToken();
    const tokenHash = hashToken(token, app.config.tokenSecret);
    const pairedAt = nowIso();

    const pair = app.db.transaction(() => {
      const updated = app.db.prepare(`
        UPDATE pairing_codes
        SET used_at = ?
        WHERE code = ? AND used_at IS NULL AND expires_at > ?
      `).run(pairedAt, code, pairedAt);

      if (updated.changes !== 1) {
        return false;
      }

      app.db.prepare(`
        INSERT INTO devices (id, name, platform, token_hash, paired_at, last_seen_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, NULL, NULL)
      `).run(deviceId, deviceName, platform, tokenHash, pairedAt);

      return true;
    });

    if (!pair()) {
      return reply.code(410).send({ error: 'Pairing code expired or already used' });
    }

    return reply.code(201).send({ deviceId, token });
  });

  app.get('/devices', { preHandler: app.authenticate }, async () => {
    const devices = app.db.prepare(`
      SELECT id, name, platform, paired_at, last_seen_at, revoked_at
      FROM devices
      WHERE revoked_at IS NULL
      ORDER BY paired_at ASC
    `).all();

    return { devices };
  });

  app.delete('/devices/:id', { preHandler: app.authenticate }, async (request, reply) => {
    app.db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ?').run(nowIso(), request.params.id);
    return reply.code(204).send();
  });
}
