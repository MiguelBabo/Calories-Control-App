import { z } from 'zod';
import { FOOD_GROUPS } from '../domain/foodGroups.js';
import { AppError } from '../middlewares/errorHandler.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { normalizeText } from '../utils/normalize.js';

// Never trust the model: even with a response schema, its answer is checked again here.
const aiFoodSchema = z.object({
  is_food: z.boolean(),
  canonical_name: z.string(),
  aliases: z.array(z.string()).default([]),
  food_type: z.enum(['simple', 'composite']),
  food_group: z.enum(FOOD_GROUPS),
  kcal_per_100: z.number().min(0).max(900),
  base_unit: z.enum(['g', 'ml']),
  serving_label: z.string(),
  serving_size: z.number().positive().max(2000),
  confidence: z.enum(['high', 'medium', 'low']),
});

const badResponse = (why) =>
  new AppError(
    'Não consegui interpretar a resposta da IA. Tente de novo ou informe o valor manualmente.',
    502,
    'AI_BAD_RESPONSE',
    { reason: why },
  );

const round1 = (n) => Math.round(n * 10) / 10;
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Returns a clean, safe food ready to be stored, or throws an AppError.
export function parseAiFood(raw) {
  const head = z.object({ is_food: z.boolean() }).safeParse(raw);
  if (!head.success) throw badResponse('missing is_food');
  if (!head.data.is_food) {
    throw new AppError('Isso não parece ser um alimento ou bebida.', 422, 'NOT_A_FOOD');
  }

  const parsed = aiFoodSchema.safeParse(raw);
  if (!parsed.success) throw badResponse('schema');
  const f = parsed.data;

  const name = capitalize(cleanLabel(f.canonical_name, 150));
  const nameNormalized = normalizeText(name);
  if (nameNormalized.length < 2 || !hasLetters(name) || looksSuspicious(name)) {
    throw badResponse('invalid name');
  }
  // A drink above 400 kcal/100 ml (pure fat/alcohol territory) is almost surely a mistake.
  if (f.base_unit === 'ml' && f.kcal_per_100 > 400)
    throw badResponse('implausible kcal for a liquid');

  const servingLabel = cleanLabel(f.serving_label, 60);
  if (!servingLabel || looksSuspicious(servingLabel)) throw badResponse('invalid serving');

  const seen = new Set([nameNormalized]);
  const aliases = [];
  for (const candidate of f.aliases) {
    const alias = cleanLabel(candidate, 60);
    const aliasNormalized = normalizeText(alias);
    if (aliasNormalized.length < 2 || !hasLetters(alias) || looksSuspicious(alias)) continue;
    if (seen.has(aliasNormalized)) continue;
    seen.add(aliasNormalized);
    aliases.push(alias);
    if (aliases.length === 5) break;
  }

  return {
    name,
    name_normalized: nameNormalized,
    food_type: f.food_type,
    food_group: f.food_group,
    kcal_per_100: round1(f.kcal_per_100),
    base_unit: f.base_unit,
    serving_label: servingLabel,
    serving_size: round1(f.serving_size),
    // The model's own certainty is capped: a generated value is never "high" (official).
    confidence: f.confidence === 'high' ? 'medium' : f.confidence,
    aliases,
  };
}
