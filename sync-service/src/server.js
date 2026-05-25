import Fastify from 'fastify';

export async function buildServer(config) {
  const app = Fastify({ logger: false });
  app.decorate('config', config);

  app.get('/health', async () => ({ ok: true }));

  return app;
}
