import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { significantTokens } from '../utils/tokens.js';

// Minimum tier of a "real" database match (see foodRepository.searchRanked):
// 4 exact, 3 prefix, 2 every word present. Tier 1 is only fuzzy (typo tolerance).
const STRONG_MATCH_TIER = 2;
const LOOKUP_CANDIDATES = 8;

// A fuzzy (tier 1) match only counts as "the user probably mistyped it" when:
//  - the query is a single word and the names are reasonably alike (0.4), or
//  - the names are very alike even with several words (0.6, e.g. "feijao carioka").
// Measured on this table: unknown foods that merely SHARE a word with another food reach 0.40-0.52
// ("bolo de cenoura" ~ "Cenoura crua"), while one-word typos run from 0.44 ("fejao") to 0.86.
const TYPO_SIMILARITY_SINGLE_WORD = 0.4;
const TYPO_SIMILARITY_MULTI_WORD = 0.6;

const looksLikeTypo = (match, wordCount) =>
  match.tier === 1 &&
  match.sim >= (wordCount === 1 ? TYPO_SIMILARITY_SINGLE_WORD : TYPO_SIMILARITY_MULTI_WORD);

function normalizedOrThrow(query) {
  const normalized = normalizeText(query);
  if (normalized.length < 2) {
    throw new AppError('Search must contain at least 2 letters or digits', 400, 'INVALID_QUERY');
  }
  return normalized;
}

export function createFoodService({ foodRepository, aiFoodService }) {
  return {
    // Database only: cheap, safe to call while the user is typing (autocomplete).
    async search(query, limit) {
      const foods = await foodRepository.search(normalizedOrThrow(query), limit);
      return { query, foods };
    },

    // "I picked/typed this food": database first, AI only when the database has no real match.
    //  - strong match       -> { source: 'db' }
    //  - probable typo     -> { source: 'db', fuzzy: true } (the user can confirm a candidate, or
    //                         resend with force = true to ask the AI)
    //  - anything else     -> asks the AI, STORES the answer, and returns the saved food
    async lookup(query, { force = false, userId } = {}) {
      const normalized = normalizedOrThrow(query);

      if (!force) {
        const ranked = await foodRepository.searchRanked(normalized, LOOKUP_CANDIDATES);
        const strong = ranked.filter((r) => r.tier >= STRONG_MATCH_TIER);
        if (strong.length > 0) {
          return { query, source: 'db', fuzzy: false, foods: strong.map((r) => r.food) };
        }
        const wordCount = significantTokens(normalized).length;
        const typoLike = ranked.filter((r) => looksLikeTypo(r, wordCount));
        if (typoLike.length > 0) {
          return { query, source: 'db', fuzzy: true, foods: typoLike.map((r) => r.food) };
        }
      }

      const food = await aiFoodService.resolve(query, userId);
      return { query, source: 'ai', fuzzy: false, foods: [food] };
    },

    async getById(id) {
      const food = await foodRepository.findById(id);
      if (!food) throw new AppError('Food not found', 404, 'FOOD_NOT_FOUND');
      return food;
    },
  };
}
