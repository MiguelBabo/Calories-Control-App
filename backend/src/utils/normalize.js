// Canonical form used to compare food names and aliases: lowercase, no accents, no punctuation,
// single spaces. "Feijão  Carioca!" and "feijao carioca" become the same string.
export function normalizeText(input) {
  return String(input ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
