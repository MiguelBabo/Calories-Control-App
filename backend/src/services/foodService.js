import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';

export function createFoodService({ foodRepository }) {
  return {
    // Phase 2: database only. The Gemini fallback (when nothing is found) is added in phase 3.
    async search(query, limit) {
      const normalized = normalizeText(query);
      if (normalized.length < 2) {
        throw new AppError(
          'Search must contain at least 2 letters or digits',
          400,
          'INVALID_QUERY',
        );
      }
      const foods = await foodRepository.search(normalized, limit);
      return { query, foods };
    },

    async getById(id) {
      const food = await foodRepository.findById(id);
      if (!food) throw new AppError('Food not found', 404, 'FOOD_NOT_FOUND');
      return food;
    },
  };
}
