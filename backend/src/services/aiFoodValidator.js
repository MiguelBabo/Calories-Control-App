import { z } from 'zod';
import { FOOD_GROUPS } from '../domain/foodGroups.js';
import { AppError } from '../middlewares/errorHandler.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { normalizeText } from '../utils/normalize.js';
import { normalizePreparation } from '../utils/preparation.js';

const badResponse = (why) =>
  new AppError(
    'Não consegui interpretar a resposta da IA. Tente de novo ou informe o valor manualmente.',
    502,
    'AI_BAD_RESPONSE',
    { reason: why },
  );

const round1 = (n) => Math.round(n * 10) / 10;
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// A short label (a food name, an alias, a component) that is safe to store or look up.
function cleanShortLabel(text, max) {
  const label = cleanLabel(text, max);
  const ok = label.length > 0 && normalizeText(label).length >= 2 && hasLetters(label);
  return ok && !looksSuspicious(label) ? label : null;
}

const headSchema = z.object({
  is_food: z.boolean(),
  kind: z.enum(['primary', 'inseparable', 'combination']),
});

// Only read when the answer is NOT a combination (then the other fields are placeholders).
const foodSchema = z.object({
  canonical_name: z.string(),
  base_name: z.string(),
  preparation: z.string(),
  aliases: z.array(z.string()).default([]),
  food_group: z.enum(FOOD_GROUPS),
  kcal_per_100: z.number().min(0).max(900),
  base_unit: z.enum(['g', 'ml']),
  serving_label: z.string(),
  serving_size: z.number().positive().max(2000),
  confidence: z.enum(['high', 'medium', 'low']),
});

// Never trust the model: even with a response schema, its answer is checked again here.
// Returns either
//   { kind: 'combination', components: [...] }   -> NOT a food: several foods typed together
//   { kind: 'primary' | 'inseparable', ...food }  -> a clean, safe food ready to be stored
// or throws an AppError.
export function parseAiFood(raw) {
  const head = headSchema.safeParse(raw);
  if (!head.success) throw badResponse('missing is_food/kind');
  if (!head.data.is_food) {
    throw new AppError('Isso não parece ser um alimento ou bebida.', 422, 'NOT_A_FOOD');
  }

  if (head.data.kind === 'combination') {
    const seen = new Set();
    const components = [];
    for (const candidate of Array.isArray(raw.components) ? raw.components : []) {
      const label = typeof candidate === 'string' ? cleanShortLabel(candidate, 60) : null;
      if (!label || seen.has(normalizeText(label))) continue;
      seen.add(normalizeText(label));
      components.push(label);
    }
    if (components.length < 2 || components.length > 6) throw badResponse('invalid components');
    return { kind: 'combination', components };
  }

  const parsed = foodSchema.safeParse(raw);
  if (!parsed.success) throw badResponse('schema');
  const f = parsed.data;

  const name = cleanShortLabel(f.canonical_name, 150);
  if (!name) throw badResponse('invalid name');
  const displayName = capitalize(name);
  // A drink above 400 kcal/100 ml (pure fat/alcohol territory) is almost surely a mistake.
  if (f.base_unit === 'ml' && f.kcal_per_100 > 400)
    throw badResponse('implausible kcal for a liquid');

  const servingLabel = cleanShortLabel(f.serving_label, 60);
  if (!servingLabel) throw badResponse('invalid serving');

  const baseName = cleanShortLabel(f.base_name, 150) ?? name;

  const seen = new Set([normalizeText(displayName)]);
  const aliases = [];
  for (const candidate of f.aliases) {
    const alias = cleanShortLabel(candidate, 60);
    if (!alias || seen.has(normalizeText(alias))) continue;
    seen.add(normalizeText(alias));
    aliases.push(alias);
    if (aliases.length === 5) break;
  }

  return {
    kind: head.data.kind,
    name: displayName,
    name_normalized: normalizeText(displayName),
    base_name: capitalize(baseName),
    preparation: normalizePreparation(f.preparation), // "" or an unknown word -> null
    food_type: head.data.kind === 'inseparable' ? 'composite' : 'simple',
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
