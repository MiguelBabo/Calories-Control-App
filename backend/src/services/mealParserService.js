import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { extractPreparation } from '../utils/preparation.js';
import { parseQuantity, prepareText, resolveQuantity, singularizeText } from '../utils/quantity.js';
import { significantTokens } from '../utils/tokens.js';
import { STRONG_TIER, looksLikeTypo } from './foodService.js';
import { segmentPrepared } from './mealSegmenter.js';

const MAX_ITEMS = 12;
const SEARCH_LIMIT = 12;
const MAX_ALTERNATIVES = 6;

const round1 = (n) => Math.round(n * 10) / 10;
const keyOf = (food) => food.base_name ?? `id:${food.id}`;
const unique = (list) => [...new Set(list)];

// Statuses of an item:
//   matched      found in the database (certainty: exact | default | preparation)
//   created      not in the database: the AI produced an isolated food and it was stored
//   typo         looks like a misspelling: the candidates need the user's confirmation
//   ambiguous    several different foods fit ("carne"): best guess + alternatives to choose from
//   unknown      nothing found and the AI could not be used (reason says why)
//   ai_unavailable / not_food / invalid / error   the AI step failed for this item only
export function createMealParserService({ foodRepository, foodDictionary, aiFoodService }) {
  // Looks the text up as written and, failing a strong match, with its words in the singular
  // ("ovos" -> "ovo", "feijões" -> "feijão").
  // BOTH forms are tried and the one with the better match wins: "ovos" alone only matches
  // "Macarrão, trigo, cru, com ovos" (a weak, accidental hit), while "ovo" is an exact alias.
  async function search(text) {
    let best = null;
    for (const variant of unique([text, singularizeText(text)])) {
      const ranked = await foodRepository.searchRanked(variant, SEARCH_LIMIT);
      const topTier = ranked.reduce((max, r) => Math.max(max, r.tier), 0);
      if (!best || topTier > best.topTier) best = { ranked, query: variant, topTier };
    }
    return best;
  }

  // Among strong matches, which BASE food is meant?
  //  - an exact name/alias hit decides;
  //  - otherwise one single base, or one single base with a hand-curated (common) row, decides;
  //  - otherwise it is ambiguous and the user must choose.
  function pickBase(strong) {
    const exact = strong.find((r) => r.tier === 4);
    if (exact) return { chosen: exact.food, ambiguous: false, others: [], exact: true };

    const groups = new Map();
    for (const { food } of strong) {
      const key = keyOf(food);
      groups.set(key, [...(groups.get(key) ?? []), food]);
    }
    const entries = [...groups.values()];
    const common = entries.filter((foods) => foods.some((f) => f.is_common));
    const decided = entries.length === 1 ? entries[0] : common.length === 1 ? common[0] : null;
    const representative = (foods) => foods.find((f) => f.is_default) ?? foods[0];

    if (decided)
      return { chosen: representative(decided), ambiguous: false, others: [], exact: false };
    return {
      chosen: representative((common.length ? common : entries)[0]),
      ambiguous: true,
      others: (common.length ? common : entries).slice(1, MAX_ALTERNATIVES + 1).map(representative),
      exact: false,
    };
  }

  // Finds the food for ONE item. Returns { status, ... } (see the statuses above).
  async function resolveFood(rest, wantedPreparation) {
    const { text: withoutPreparation } = extractPreparation(normalizeText(rest));

    // 1. the phrase as typed ("frango grelhado", "batata frita") may be an exact name or alias
    const whole = await search(rest);
    const exactWhole = whole.ranked.find((r) => r.tier === 4);
    if (exactWhole) return { status: 'matched', certainty: 'exact', food: exactWhole.food };

    // 2. without the preparation word, find the base food, then pick/generate the preparation
    const source = wantedPreparation ? await search(withoutPreparation) : whole;
    const strong = source.ranked.filter((r) => r.tier >= STRONG_TIER);

    if (strong.length > 0) {
      const { chosen, ambiguous, others, exact } = pickBase(strong);
      const all = chosen.base_name ? await foodRepository.findByBase(chosen.base_name) : [chosen];

      if (wantedPreparation) {
        const wanted = all.find((f) => f.preparation === wantedPreparation);
        if (wanted) {
          return {
            status: ambiguous ? 'ambiguous' : 'matched',
            certainty: 'preparation',
            food: wanted,
            others,
            preparations: all,
          };
        }
        // This base has no such preparation yet: it can be generated for THIS base.
        return {
          status: 'missing_preparation',
          baseName: chosen.base_name,
          preparation: wantedPreparation,
          fallback: all.find((f) => f.is_default) ?? all[0],
          preparations: all,
          others,
        };
      }

      const food = all.find((f) => f.is_default) ?? all.find((f) => f.id === chosen.id) ?? all[0];
      return {
        status: ambiguous ? 'ambiguous' : 'matched',
        certainty: exact ? 'exact' : 'default',
        food,
        others,
        preparations: all,
      };
    }

    // 3. nothing strong: a probable misspelling?
    const words = significantTokens(normalizeText(rest)).length;
    const typoLike = whole.ranked.filter((r) => looksLikeTypo(r, words, whole.query));
    if (typoLike.length > 0) {
      return {
        status: 'typo',
        food: typoLike[0].food,
        others: typoLike.slice(1, MAX_ALTERNATIVES + 1).map((r) => r.food),
      };
    }
    return { status: 'unknown' };
  }

  // The AI step for something the database does not have.
  async function resolveWithAi(rest, userId, { preparation, baseName }, depth) {
    if (!aiFoodService.isConfigured) return { status: 'unknown', reason: 'ai_not_configured' };

    try {
      const result = await aiFoodService.resolve(rest, userId, { preparation, baseName });
      if (result.food) return { status: 'created', food: result.food };
      if (depth >= 1) return { status: 'unknown', reason: 'nested_combination' };
      return { status: 'combination', components: result.combination };
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      const error = { code: err.code, message: err.message, details: err.details };
      if (err.code === 'NOT_A_FOOD') return { status: 'not_food', error };
      if (err.code === 'INVALID_QUERY') return { status: 'invalid', error };
      if (['AI_UNAVAILABLE', 'AI_RATE_LIMITED', 'AI_MISCONFIGURED'].includes(err.code)) {
        return { status: 'ai_unavailable', error };
      }
      return { status: 'error', error };
    }
  }

  // One typed piece ("200g de arroz") -> one or more items (a combination from the AI expands).
  async function resolvePart(part, userId, depth = 0, origin = null) {
    const qty = parseQuantity(part);
    const rest = qty.rest;
    if (!rest)
      return [
        {
          text: part,
          status: 'invalid',
          food: null,
          quantity: null,
          kcal: null,
          warnings: ['empty_item'],
        },
      ];

    const { preparation } = extractPreparation(normalizeText(rest));
    let resolution = await resolveFood(rest, preparation);
    let aiHints = {};

    if (resolution.status === 'unknown') {
      aiHints = { preparation, baseName: null };
    } else if (resolution.status === 'missing_preparation') {
      aiHints = { preparation: resolution.preparation, baseName: resolution.baseName };
    }

    if (resolution.status === 'unknown' || resolution.status === 'missing_preparation') {
      const ai = await resolveWithAi(rest, userId, aiHints, depth);

      if (ai.status === 'combination') {
        const items = [];
        for (const component of ai.components) {
          // The AI's wording ("Pão") goes through the same text preparation as typed input.
          const text = prepareText(component);
          if (!text) continue;
          items.push(...(await resolvePart(text, userId, depth + 1, part)));
        }
        if (qty.amount !== null)
          items.forEach((item) => item.warnings.push('quantity_not_distributed'));
        return items;
      }

      if (ai.status === 'created') {
        resolution = { ...resolution, status: 'created', food: ai.food };
      } else {
        // The AI could not help. A missing preparation still has a usable stand-in.
        resolution = {
          ...resolution,
          ...ai,
          food: resolution.fallback ?? null,
          standIn: Boolean(resolution.fallback),
        };
      }
    }

    return [await buildItem(part, qty, resolution, origin)];
  }

  async function buildItem(part, qty, resolution, origin) {
    const { status, food = null } = resolution;
    const warnings = [];
    if (origin) warnings.push('from_combination');

    const quantity = food ? resolveQuantity(qty, food) : null;
    if (quantity?.needs_quantity) warnings.push('needs_quantity');
    if (quantity?.defaulted) warnings.push('quantity_defaulted');
    if (quantity?.approximate) warnings.push('quantity_approximate');
    if (food && food.source === 'ai') warnings.push('unverified_ai_value');
    if (food && food.source === 'estimate') warnings.push('estimated_value');
    if (resolution.standIn) warnings.push('stand_in_preparation');
    if (resolution.reason) warnings.push(resolution.reason);

    const usable = food && quantity && quantity.value !== null && status !== 'ai_unavailable';
    const kcal = usable ? round1((quantity.value * food.kcal_per_100) / 100) : null;

    let preparations = [];
    if (food?.base_name) {
      const all = resolution.preparations ?? (await foodRepository.findByBase(food.base_name));
      preparations = all.map((f) => ({
        id: f.id,
        name: f.name,
        preparation: f.preparation,
        kcal_per_100: f.kcal_per_100,
        is_default: f.is_default,
      }));
    }

    return {
      text: part,
      origin_text: origin,
      status,
      certainty: resolution.certainty ?? null,
      food,
      alternatives: resolution.others ?? [],
      preparations,
      quantity: quantity && { ...quantity, requested: { amount: qty.amount, unit: qty.unit } },
      kcal,
      needs_confirmation: ['typo', 'ambiguous'].includes(status) || Boolean(resolution.standIn),
      warnings,
      ...(resolution.error ? { error: resolution.error } : {}),
    };
  }

  return {
    // Resolves the text of ONE food the way parse() would, without totals. The pending-entry
    // worker uses it to retry a food that the AI could not resolve earlier.
    async resolveText(text, userId) {
      await foodDictionary.ensureLoaded();
      const prepared = prepareText(text);
      return prepared ? resolvePart(prepared, userId) : [];
    },

    async parse(text, { userId }) {
      await foodDictionary.ensureLoaded();

      const prepared = prepareText(text);
      const parts = segmentPrepared(prepared, (t) => foodDictionary.isKnown(t));
      if (parts.length === 0) {
        throw new AppError('Escreva pelo menos um alimento.', 400, 'EMPTY_MEAL');
      }
      if (parts.length > MAX_ITEMS) {
        throw new AppError(
          `Muitos itens de uma vez (máximo ${MAX_ITEMS}). Divida em duas refeições.`,
          400,
          'TOO_MANY_ITEMS',
        );
      }

      const items = [];
      // One at a time: keeps the AI usage (and its per-user limit) predictable.
      for (const part of parts) items.push(...(await resolvePart(part, userId)));

      const counted = items.filter((i) => typeof i.kcal === 'number');
      return {
        text,
        items,
        totals: {
          kcal: round1(counted.reduce((sum, i) => sum + i.kcal, 0)),
          items_counted: counted.length,
          items_total: items.length,
          // complete = every item has a number and nothing waits for the user's confirmation
          complete: counted.length === items.length && items.every((i) => !i.needs_confirmation),
        },
      };
    },
  };
}
