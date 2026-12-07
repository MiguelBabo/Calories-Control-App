import { env } from './config/env.js';
import { db } from './db.js';
import { createApp } from './app.js';
import { createGeminiClient } from './services/gemini/geminiClient.js';

const gemini = env.GEMINI_API_KEY
  ? createGeminiClient({
      apiKey: env.GEMINI_API_KEY,
      model: env.GEMINI_MODEL,
      thinkingLevel: env.GEMINI_THINKING_LEVEL,
      timeoutMs: env.GEMINI_TIMEOUT_MS,
    })
  : null;
if (!gemini) console.warn('GEMINI_API_KEY not set: AI food lookup is disabled.');

const app = createApp({
  db,
  corsOrigin: env.CORS_ORIGIN,
  auth: {
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    bcryptRounds: env.BCRYPT_ROUNDS,
  },
  trustProxy: env.NODE_ENV === 'production',
  gemini,
  aiLookupsPerMinute: env.AI_LOOKUPS_PER_MINUTE,
  timezone: env.APP_TIMEZONE,
});

const server = app.listen(env.PORT, () => {
  console.log(`API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await db.destroy();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
