import { singularizeText } from '../utils/quantity.js';
import { significantTokens } from '../utils/tokens.js';

// In-memory index of every food name and alias, so the meal parser can ask "do we already have
// this?" dozens of times per phrase without touching the database. Rebuilt every `ttlMs` and
// right after a new food is stored.
//
// "Known" mirrors the strong tiers of the SQL search (foodRepository.searchRanked):
//   exact name/alias, a name/alias that STARTS with the text, or every word starting a word.
export function createFoodDictionary({ foodRepository, ttlMs = 60_000, now = () => Date.now() }) {
  let docs = [];
  let exact = new Set();
  let loadedAt = -Infinity;
  let loading = null;

  async function load() {
    const rows = await foodRepository.listSearchDocs();
    docs = rows.map((r) => ` | ${[r.name_normalized, ...r.aliases].join(' | ')}`);
    exact = new Set(rows.flatMap((r) => [r.name_normalized, ...r.aliases]));
    loadedAt = now();
  }

  function matches(q) {
    if (exact.has(q)) return true;
    const prefix = ` | ${q}`;
    const tokens = significantTokens(q).map((t) => ` ${t}`);
    return docs.some((text) => text.includes(prefix) || tokens.every((t) => text.includes(t)));
  }

  return {
    async ensureLoaded() {
      if (now() - loadedAt < ttlMs) return;
      loading ??= load().finally(() => {
        loading = null;
      });
      await loading;
    },

    // Synchronous: call ensureLoaded() first.
    isKnown(text) {
      const q = String(text).trim();
      if (!q) return false;
      return matches(q) || matches(singularizeText(q)); // "ovos" -> "ovo"
    },

    invalidate() {
      loadedAt = -Infinity;
    },
  };
}
