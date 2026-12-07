import { Router } from 'express';

export function createHealthRouter(db) {
  const router = Router();

  // Liveness: does not touch the database (used by the hosting platform).
  router.get('/', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: confirms the database connection.
  router.get('/db', async (_req, res, next) => {
    try {
      await db.raw('select 1');
      res.json({ status: 'ok', database: 'up' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
