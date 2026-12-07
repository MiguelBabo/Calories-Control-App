// Connecting words ignored when matching "every word of the query" ("peito de frango").
export const STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'na', 'no']);

// Words of an ALREADY NORMALIZED query that carry meaning. If the query is only connecting
// words, they are all kept so that the search never ends up with nothing to match.
export function significantTokens(normalizedQuery) {
  const all = normalizedQuery.split(' ').filter(Boolean);
  const significant = all.filter((token) => !STOPWORDS.has(token));
  return significant.length > 0 ? significant : all;
}
