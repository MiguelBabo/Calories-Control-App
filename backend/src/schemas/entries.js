import { z } from 'zod';
import { MEAL_TYPES } from '../domain/mealTypes.js';
import { isRealDate } from '../utils/dates.js';

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine(isRealDate, 'Not a real calendar date');

// grams or ml, in the unit of the food itself
const quantity = z.number().min(0.1).max(10000);

export const createEntriesSchema = z.object({
  meal_type: z.enum(MEAL_TYPES),
  consumed_on: date.optional(), // default: today in the family's time zone
  raw_text: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.union([
        z.object({ food_id: z.uuid(), quantity }),
        // wait for the AI: the `text` of an item that POST /meals/parse marked ai_unavailable
        z.object({ pending_text: z.string().trim().min(2).max(100) }),
      ]),
    )
    .min(1)
    .max(30),
});

export const updateEntrySchema = z
  .object({
    meal_type: z.enum(MEAL_TYPES).optional(),
    consumed_on: date.optional(),
    quantity: quantity.optional(),
    food_id: z.uuid().optional(),
  })
  .refine((fields) => Object.keys(fields).length > 0, 'Send at least one field to change');

export const dayQuerySchema = z.object({ date: date.optional() });

export const entryIdParamsSchema = z.object({ id: z.uuid() });
