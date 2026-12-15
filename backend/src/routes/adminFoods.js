import { Router } from 'express';
import { requireRole } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import {
  adminAliasBodySchema,
  adminAliasParamsSchema,
  adminFoodIdSchema,
  adminListQuerySchema,
  adminUpdateFoodSchema,
} from '../schemas/adminFoods.js';

// Food curation: admin only.
export function createAdminFoodsRouter({ controller, requireAuth }) {
  const router = Router();
  const id = validate(adminFoodIdSchema, 'params');

  router.use(requireAuth, requireRole('admin'));
  router.get('/', validate(adminListQuerySchema, 'query'), controller.list);
  router.get('/:id', id, controller.get);
  router.patch('/:id', id, validate(adminUpdateFoodSchema), controller.update);
  router.delete('/:id', id, controller.remove);
  router.post('/:id/approve', id, controller.approve);
  router.post('/:id/make-default', id, controller.makeDefault);
  router.post('/:id/aliases', id, validate(adminAliasBodySchema), controller.addAlias);
  router.delete(
    '/:id/aliases/:aliasId',
    validate(adminAliasParamsSchema, 'params'),
    controller.removeAlias,
  );

  return router;
}
