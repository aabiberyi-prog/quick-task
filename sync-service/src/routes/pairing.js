import { randomInt } from 'node:crypto';
const codeAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const allowedPlatforms = new Set(['windows', 'ios_app', 'ios_keyboard']);

function createPairingCode() {
  let code = '';
  for (let index = 0; index < 8; index += 1) {
    code += codeAlphabet[randomInt(codeAlphabet.length)];
  }
  return code;
}

function expiresAtFromNow() {
  return new Date(Date.now() + 10 * 60 * 1000).toISOString();
}

export async function registerPairingRoutes(app) {
  app.post('/pairing-codes', async (request, reply) => {
    const { deviceName, platform } = request.body ?? {};
    if (!deviceName || !platform) {
      return reply.code(400).send({ error: 'deviceName and platform are required' });
    }
    if (!allowedPlatforms.has(platform)) {
      return reply.code(400).send({ error: 'Invalid platform' });
    }

    const expiresAt = expiresAtFromNow();
    let code = createPairingCode();
    while (app.db.prepare('SELECT code FROM pairing_codes WHERE code = ?').get(code)) {
      code = createPairingCode();
    }

    app.db.prepare(`
      INSERT INTO pairing_codes (code, created_by_device_name, created_by_platform, expires_at, used_at)
      VALUES (?, ?, ?, ?, NULL)
    `).run(code, deviceName, platform, expiresAt);

    return reply.code(201).send({ code, expiresAt });
  });
}
