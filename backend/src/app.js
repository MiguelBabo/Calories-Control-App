import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createHealthRouter } from './routes/health.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';

// The app is built from injected dependencies so tests can swap them (database, Gemini...).
export function createApp({ db, corsOrigin }) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json({ limit: '50kb' }));

  app.use('/health', createHealthRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
