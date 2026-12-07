import { z } from 'zod';
import { FOOD_GROUPS } from '../domain/foodGroups.js';
import { PREPARATIONS } from '../utils/preparation.js';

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

// A food typed in by hand (the AI was unavailable, or the person simply knows the value).
export const manualFoodBodySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    kcal_per_100: z.number().min(0).max(900), // per 100 g or per 100 ml
    base_unit: z.enum(['g', 'ml']).default('g'),
    serving_label: z.string().trim().min(1).max(60).optional(),
    serving_size: z.number().positive().max(2000).optional(),
    food_group: z.enum(FOOD_GROUPS).optional(),
    base_name: z.string().trim().min(2).max(100).optional(), // to add a preparation to an existing base
    preparation: z.enum(PREPARATIONS).optional(),
    // the text the person was searching for: it becomes an alias, so the next search finds it
    for_query: z.string().trim().min(2).max(100).optional(),
  })
  .refine((f) => (f.serving_label === undefined) === (f.serving_size === undefined), {
    message: 'Send serving_label and serving_size together, or neither',
    path: ['serving_size'],
  });
