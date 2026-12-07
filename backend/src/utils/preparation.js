import { normalizeText } from './normalize.js';

// The cooking methods TACO uses at the end of its names (measured on the real table).
export const PREPARATIONS = [
  'cru',
  'cozido',
  'grelhado',
  'assado',
  'frito',
  'refogado',
  'à milanesa',
];

// every spelling (already normalized: no accents) -> canonical masculine form
const FORMS = new Map();
const add = (canonical, ...forms) => forms.forEach((f) => FORMS.set(f, canonical));
add('cru', 'cru', 'crua', 'crus', 'cruas');
add('cozido', 'cozido', 'cozida', 'cozidos', 'cozidas', 'fervido', 'fervida');
add('grelhado', 'grelhado', 'grelhada', 'grelhados', 'grelhadas');
add('assado', 'assado', 'assada', 'assados', 'assadas');
add('frito', 'frito', 'frita', 'fritos', 'fritas');
add('refogado', 'refogado', 'refogada', 'refogados', 'refogadas');
add('à milanesa', 'empanado', 'empanada', 'empanados', 'empanadas', 'milanesa');

// "cozida" / "Cozido" / "a milanesa" -> "cozido" / "à milanesa" (null if not a known preparation)
export function normalizePreparation(value) {
  const n = normalizeText(value ?? '');
  if (!n) return null;
  if (n === 'a milanesa') return 'à milanesa';
  return FORMS.get(n) ?? null;
}

// "frango frito" -> { text: 'frango', preparation: 'frito' } on an ALREADY NORMALIZED text.
// If the text is nothing but a preparation word, it is left untouched.
export function extractPreparation(normalizedText) {
  const tokens = normalizedText.split(' ').filter(Boolean);
  let found = null;
  const kept = [];

  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === 'a' && tokens[i + 1] === 'milanesa') {
      found = 'à milanesa';
      i += 1;
      continue;
    }
    const prep = FORMS.get(tokens[i]);
    if (prep) {
      found = prep;
      continue;
    }
    kept.push(tokens[i]);
  }

  if (!found || kept.length === 0) return { text: normalizedText, preparation: null };
  return { text: kept.join(' '), preparation: found };
}

// TACO name -> base food + preparation:
//   "Frango, peito, sem pele, grelhado" -> { base: "Frango, peito, sem pele", preparation: "grelhado" }
//   "Ovo, de galinha, inteiro, cozido/10minutos" -> preparation "cozido"
//   "Azeite, de oliva, extra virgem" -> no preparation: the whole name is the base.
export function deriveBaseAndPreparation(name) {
  const parts = name.split(',').map((p) => p.trim());
  const last = parts.at(-1) ?? '';
  const head = normalizeText(last.split('/')[0]); // "cozida/10minutos" -> "cozida"
  const preparation =
    parts.length > 1 ? (head === 'a milanesa' ? 'à milanesa' : FORMS.get(head)) : null;
  if (!preparation) return { base: name, preparation: null };
  return { base: parts.slice(0, -1).join(', '), preparation };
}
