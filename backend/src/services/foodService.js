import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { parseQuantity } from '../utils/quantity.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { significantTokens } from '../utils/tokens.js';
import { segmentMeal } from './mealSegmenter.js';

// Minimum tier of a "real" database match (see foodRepository.searchRanked):
// 4 exact, 3 prefix, 2 every word present. Tier 1 is only fuzzy (typo tolerance).
const STRONG_MATCH_TIER = 2;
const LOOKUP_CANDIDATES = 8;

// A fuzzy (tier 1) match only counts as "the user probably mistyped it" when:
//  - the query is a single word and the names are reasonably alike (0.4), or
//  - the names are very alike even with several words (0.6, e.g. "feijao carioka").
// Measured on this table: unknown foods that merely SHARE a word with another food reach 0.40-0.52
// ("bolo de cenoura" ~ "Cenoura crua"), while one-word typos run from 0.44 ("fejao") to 0.86.
export const TYPO_SIMILARITY_SINGLE_WORD = 0.4;
export const TYPO_SIMILARITY_MULTI_WORD = 0.6;

// "goiabada" is "goiaba" + "da": a DIFFERENT food (the sweet), not a misspelling of the fruit.
// A single word that EXTENDS a word of the food's name by 2+ letters is never a typo of it
// (bananada, laranjada, pessegada...). One extra letter ("bananna", "pizzza") still is.
const extendsAWordOf = (query, food) =>
  normalizeText(food.name)
    .split(' ')
    .some((word) => word.length >= 4 && query.startsWith(word) && query.length - word.length >= 2);

export const looksLikeTypo = (match, wordCount, query) => {
  if (match.tier !== 1) return false;
  if (wordCount === 1 && extendsAWordOf(query, match.food)) return false;
  return match.sim >= (wordCount === 1 ? TYPO_SIMILARITY_SINGLE_WORD : TYPO_SIMILARITY_MULTI_WORD);
};

export const STRONG_TIER = STRONG_MATCH_TIER;

function normalizedOrThrow(query) {
  const normalized = normalizeText(query);
  if (normalized.length < 2) {
    throw new AppError('Search must contain at least 2 letters or digits', 400, 'INVALID_QUERY');
  }
  return normalized;
}

export function createFoodService({ foodRepository, aiFoodService, foodDictionary }) {
  return {
    // Database only: cheap, safe to call while the user is typing (autocomplete).
    async search(query, limit) {
      const foods = await foodRepository.search(normalizedOrThrow(query), limit);
      return { query, foods };
    },

    // "I picked/typed this ONE food": database first, AI only when the database has no real match.
    //  - strong match       -> { source: 'db' }
    //  - probable typo     -> { source: 'db', fuzzy: true } (the user can confirm a candidate, or
    //                         resend with force = true to ask the AI)
    //  - anything else     -> asks the AI, STORES the answer, and returns the saved food
    // A phrase that is really SEVERAL foods ("arroz com frango") is refused with 422
    // LOOKS_LIKE_A_MEAL: those go through POST /meals/parse, which splits them first.
    async lookup(query, { force = false, userId } = {}) {
      const normalized = normalizedOrThrow(query);

      // Links, markup and symbol soup are refused up front (before the meal check would
      // mistake their "/" or "." for separators).
      const label = cleanLabel(query, 80);
      if (!hasLetters(label) || looksSuspicious(label)) {
        throw new AppError('Esse texto não parece o nome de um alimento.', 400, 'INVALID_QUERY');
      }

      if (!force) {
        const ranked = await foodRepository.searchRanked(normalized, LOOKUP_CANDIDATES);
        const strong = ranked.filter((r) => r.tier >= STRONG_MATCH_TIER);
        if (strong.length > 0) {
          return { query, source: 'db', fuzzy: false, foods: strong.map((r) => r.food) };
        }
        const wordCount = significantTokens(normalized).length;
        const typoLike = ranked.filter((r) => looksLikeTypo(r, wordCount, normalized));
        if (typoLike.length > 0) {
          return { query, source: 'db', fuzzy: true, foods: typoLike.map((r) => r.food) };
        }
      }

      await foodDictionary.ensureLoaded();
      const parts = segmentMeal(query, (t) => foodDictionary.isKnown(t));
      if (parts.length >= 2) {
        throw new AppError(
          'Isso parece mais de um alimento. Envie a frase inteira para a análise de refeições.',
          422,
          'LOOKS_LIKE_A_MEAL',
          { items: parts.map((p) => parseQuantity(p).rest), use: 'POST /meals/parse' },
        );
      }

      const result = await aiFoodService.resolve(query, userId);
      if (result.combination) {
        throw new AppError(
          'Isso parece mais de um alimento. Envie a frase inteira para a análise de refeições.',
          422,
          'LOOKS_LIKE_A_MEAL',
          { items: result.combination, use: 'POST /meals/parse' },
        );
      }
      return { query, source: 'ai', fuzzy: false, foods: [result.food] };
    },

    async getById(id) {
      const food = await foodRepository.findById(id);
      if (!food) throw new AppError('Food not found', 404, 'FOOD_NOT_FOUND');
      return food;
    },
  };
}
