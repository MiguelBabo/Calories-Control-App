import { Router } from 'express';
import { requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { createUserSchema } from '../schemas/auth.js';

// Registration is closed: only an admin can create accounts.
export function createUsersRouter({ controller, requireAuth }) {
  const router = Router();

  router.use(requireAuth, requireRole('admin'));
  router.post('/', validate(createUserSchema), controller.create);
  router.get('/', controller.list);

  return router;
}
