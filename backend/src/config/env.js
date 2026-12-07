import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const nodeEnv = process.env.NODE_ENV ?? 'development';

// In production the platform (Render/Railway) injects variables, so a missing file is fine.
dotenv.config({
  path: path.join(backendRoot, nodeEnv === 'test' ? '.env.test' : '.env'),
  quiet: true,
});

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).default(3333),
  DATABASE_URL: z.string().url(),
  DATABASE_SSL: booleanFromString,
  CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
  throw new Error(`Invalid environment variables:\n  ${problems}`);
}

export const env = Object.freeze(parsed.data);
