import { z } from 'zod';

export const searchFoodsQuerySchema = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export const foodIdParamsSchema = z.object({
  id: z.uuid(),
});

export const lookupFoodBodySchema = z.object({
  query: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  // true = "none of these is what I meant": skip the database and ask the AI.
  force: z.boolean().default(false),
});
