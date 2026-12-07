import { Router } from 'express';
import { validate } from '../middlewares/validate.js';
import {
  createEntriesSchema,
  dayQuerySchema,
  entryIdParamsSchema,
  updateEntrySchema,
} from '../schemas/entries.js';

export function createEntriesRouter({ controller, requireAuth }) {
  const router = Router();

  router.use(requireAuth);
  router.post('/', validate(createEntriesSchema), controller.create);
  router.get('/', validate(dayQuerySchema, 'query'), controller.day);
  router.patch(
    '/:id',
    validate(entryIdParamsSchema, 'params'),
    validate(updateEntrySchema),
    controller.update,
  );
  router.post('/:id/retry', validate(entryIdParamsSchema, 'params'), controller.retry);
  router.delete('/:id', validate(entryIdParamsSchema, 'params'), controller.remove);

  return router;
}
