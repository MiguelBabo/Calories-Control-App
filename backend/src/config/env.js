import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { isValidTimeZone } from '../utils/dates.js';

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
  // HS256 signing key: at least 32 chars, random, different per environment.
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must have at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  // Gemini (free tier). Optional: without a key the AI lookup answers 503 AI_NOT_CONFIGURED.
  // An empty "GEMINI_API_KEY=" line counts as not set.
  GEMINI_API_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(20, 'GEMINI_API_KEY looks too short').optional(),
  ),
  GEMINI_MODEL: z.string().min(3).default('gemini-3.5-flash-lite'),
  GEMINI_THINKING_LEVEL: z.enum(['minimal', 'low', 'medium', 'high']).default('low'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
  // Shared key: limits how many AI lookups ONE user may trigger per minute.
  AI_LOOKUPS_PER_MINUTE: z.coerce.number().int().min(1).max(60).default(6),
  // Retries of entries waiting for the AI. 0 disables the worker.
  PENDING_WORKER_INTERVAL_MS: z.coerce.number().int().min(0).max(3_600_000).default(30_000),
  PENDING_MAX_PER_TICK: z.coerce.number().int().min(1).max(20).default(3),
  // Time zone of the family: decides what "today" is (the server itself runs in UTC).
  APP_TIMEZONE: z
    .string()
    .default('America/Sao_Paulo')
    .refine(isValidTimeZone, 'APP_TIMEZONE must be a valid IANA time zone'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
  throw new Error(`Invalid environment variables:\n  ${problems}`);
}

export const env = Object.freeze(parsed.data);
