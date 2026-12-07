import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import { parseMealBodySchema } from '../schemas/meals.js';

export function createMealsRouter({ controller, requireAuth }) {
  const router = Router();

  router.use(requireAuth);
  // "arroz com frango, 2 ovos e 1 banana" -> separate items with quantity and kcal.
  // Nothing is saved here: it only analyses the text (new isolated foods may be stored).
  router.post('/parse', validate(parseMealBodySchema), controller.parse);

  return router;
}
