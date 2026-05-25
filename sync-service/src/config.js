import { z } from 'zod';

const envSchema = z.object({
  QUICKTASK_DATABASE_PATH: z.string().default('/data/quicktask.sqlite'),
  QUICKTASK_IMAGE_ROOT: z.string().default('/data/images'),
  QUICKTASK_TOKEN_SECRET: z.string().min(16),
  QUICKTASK_BOOTSTRAP_SECRET: z.string().min(16).optional(),
  QUICKTASK_PUBLIC_BASE_URL: z.string().url(),
  QUICKTASK_PORT: z.coerce.number().int().positive().default(8080),
});

export function loadConfig(env = process.env) {
  const parsed = envSchema.parse(env);
  return {
    databasePath: parsed.QUICKTASK_DATABASE_PATH,
    imageRoot: parsed.QUICKTASK_IMAGE_ROOT,
    tokenSecret: parsed.QUICKTASK_TOKEN_SECRET,
    bootstrapSecret: parsed.QUICKTASK_BOOTSTRAP_SECRET,
    publicBaseUrl: parsed.QUICKTASK_PUBLIC_BASE_URL,
    port: parsed.QUICKTASK_PORT,
    maxImageBytes: 10 * 1024 * 1024,
    maxImagesPerItem: 20,
  };
}
