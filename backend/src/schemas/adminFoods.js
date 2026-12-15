import { z } from 'zod';
import { FOOD_GROUPS } from '../domain/foodGroups.js';
import { PREPARATIONS } from '../utils/preparation.js';

export const adminFoodIdSchema = z.object({ id: z.uuid() });
export const adminAliasParamsSchema = z.object({ id: z.uuid(), aliasId: z.uuid() });

const emptyToUndefined = (v) => (v === '' ? undefined : v);

export const adminListQuerySchema = z.object({
  // pending = fila de revisão (padrão), reviewed = já revisados, all = tudo
  review: z.enum(['pending', 'reviewed', 'all']).default('pending'),
  q: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(100).optional()),
  source: z.preprocess(
    emptyToUndefined,
    z.enum(['taco', 'estimate', 'ai', 'manual', 'admin']).optional(),
  ),
  confidence: z.preprocess(emptyToUndefined, z.enum(['high', 'medium', 'low']).optional()),
  food_group: z.preprocess(emptyToUndefined, z.enum(FOOD_GROUPS).optional()),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const adminUpdateFoodSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    kcal_per_100: z.number().min(0).max(900),
    base_unit: z.enum(['g', 'ml']),
    serving_label: z.string().trim().min(1).max(60).nullable(),
    serving_size: z.number().positive().max(2000).nullable(),
    food_group: z.enum(FOOD_GROUPS).nullable(),
    preparation: z.enum(PREPARATIONS).nullable(),
    confidence: z.enum(['high', 'medium', 'low']),
    is_common: z.boolean(),
    // where the corrected value comes from (TACO table, label...). Required when kcal changes.
    source_ref: z.string().trim().min(3).max(255),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: 'Send at least one field to change' })
  .refine((b) => (b.serving_label === undefined) === (b.serving_size === undefined), {
    message: 'Send serving_label and serving_size together',
    path: ['serving_size'],
  })
  .refine((b) => (b.serving_label === null) === (b.serving_size === null), {
    message: 'serving_label and serving_size must be both null or both set',
    path: ['serving_size'],
  });

export const adminAliasBodySchema = z.object({ alias: z.string().trim().min(2).max(100) });
