import { createHash, randomBytes } from 'node:crypto';

export function createToken() {
  return `qt_${randomBytes(32).toString('base64url')}`;
}

export function hashToken(token, secret) {
  return createHash('sha256').update(`${secret}:${token}`).digest('hex');
}

export async function authenticate(request, reply) {
  const authorization = request.headers.authorization;
  const match = typeof authorization === 'string' && authorization.match(/^Bearer (.+)$/);
  if (!match) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  const tokenHash = hashToken(match[1], request.server.config.tokenSecret);
  const device = request.server.db.prepare(`
    SELECT id, name, platform, paired_at, last_seen_at
    FROM devices
    WHERE token_hash = ? AND revoked_at IS NULL
  `).get(tokenHash);

  if (!device) {
    return reply.code(401).send({ error: 'Unauthorized' });
  }

  const lastSeenAt = new Date().toISOString();
  request.server.db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(lastSeenAt, device.id);
  request.device = { ...device, last_seen_at: lastSeenAt };
}
