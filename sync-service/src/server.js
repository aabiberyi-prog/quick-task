import Fastify from 'fastify';
import { authenticate } from './auth.js';
import { openDatabase, migrate } from './db.js';
import { registerCopyItemRoutes } from './routes/copy-items.js';
import { registerClipboardRoutes } from './routes/clipboard.js';
import { registerDeviceRoutes } from './routes/devices.js';
import { registerImageRoutes } from './routes/images.js';
import { registerPairingRoutes } from './routes/pairing.js';

export async function buildServer(config) {
  const app = Fastify({ logger: false });
  const db = openDatabase(config.databasePath);
  migrate(db);

  app.decorate('config', config);
  app.decorate('db', db);
  app.decorate('authenticate', authenticate);

  app.get('/health', async () => ({ ok: true }));
  await registerPairingRoutes(app);
  await registerDeviceRoutes(app);
  await registerCopyItemRoutes(app);
  await registerImageRoutes(app);
  await registerClipboardRoutes(app);

  app.addHook('onClose', async () => {
    db.close();
  });

  return app;
}
