import { Router } from 'express';

// "Is the AI usable right now, and if not, when is it expected back?" (for a banner in the UI)
export function createAiRouter({ aiFoodService, requireAuth }) {
  const router = Router();
  router.get('/status', requireAuth, (_req, res) => {
    res.json(aiFoodService.status());
  });
  return router;
}
