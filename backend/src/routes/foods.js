import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { foodIdParamsSchema, searchFoodsQuerySchema } from '../schemas/foods.js';

export function createFoodsRouter({ controller, requireAuth }) {
  const router = Router();

  router.use(requireAuth);
  router.get('/search', validate(searchFoodsQuerySchema, 'query'), controller.search);
  router.get('/:id', validate(foodIdParamsSchema, 'params'), controller.get);

  return router;
}
