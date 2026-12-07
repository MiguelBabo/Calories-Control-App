import { normalizeText } from './normalize.js';

// ─── Text preparation ───────────────────────────────────────────────────────────
// Turns what the user typed into a lowercase, accent-free string where:
//  - number words and fractions became digits ("duas", "meia", "1/2", "1 e meia");
//  - hard separators (, ; . + & / new line " - ") became " | ";
//  - decimal commas became dots ("0,5" -> "0.5") and other punctuation became spaces.

const WORD_NUMBERS = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  meio: 0.5,
  meia: 0.5,
};
const NUMBER_WORDS = 'um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez';

export function prepareText(raw) {
  let t = String(raw ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[\n\r]+/g, ' | ') // before control characters are blanked out
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ');

  t = t.replace(/\b(\d+)\s*\/\s*(\d+)\b/g, (_, a, b) => String(Number(a) / Number(b))); // 1/2
  t = t.replace(/\bc\//g, ' com ');
  t = t.replace(/(\d),(\d)/g, '$1.$2');
  t = t.replace(/\b(junto com|acompanhad[oa]s? (?:de|com))\b/g, ' com ');
  t = t.replace(new RegExp(`\\b(${NUMBER_WORDS})\\s+e\\s+(meio|meia)\\b`, 'g'), (_, w) =>
    String(WORD_NUMBERS[w] + 0.5),
  );
  t = t.replace(/\b(\d+(?:\.\d+)?)\s+e\s+(meio|meia)\b/g, (_, n) => String(Number(n) + 0.5));
  t = t.replace(new RegExp(`\\b(${NUMBER_WORDS}|meio|meia)\\b`, 'g'), (w) =>
    String(WORD_NUMBERS[w]),
  );

  t = t.replace(/(?<!\d)\.|\.(?!\d)/g, ' | '); // a period that is not a decimal point
  t = t.replace(/[,;+&/\n\r]|\s-\s/g, ' | ');
  t = t.replace(/[^a-z0-9.|\s]/g, ' ');
  return t
    .replace(/\s+/g, ' ')
    .replace(/(\|\s*)+/g, '| ')
    .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
    .trim();
}

// ─── Plural → singular (only used on units and on food words as a second attempt) ───
export function singular(word) {
  if (word.length < 4) return word;
  if (word.endsWith('oes') || word.endsWith('aes')) return `${word.slice(0, -3)}ao`; // paes, feijoes
  if (word.endsWith('eis')) return `${word.slice(0, -3)}el`; // pasteis
  if (word.endsWith('res') && word.length > 4) return word.slice(0, -2); // colheres
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

export const singularizeText = (text) =>
  text
    .split(' ')
    .map((w) => (/^\d/.test(w) ? w : singular(w)))
    .join(' ');

// ─── Units ──────────────────────────────────────────────────────────────────────
const METRIC = {
  g: { kind: 'mass', factor: 1 },
  kg: { kind: 'mass', factor: 1000 },
  ml: { kind: 'volume', factor: 1 },
  l: { kind: 'volume', factor: 1000 },
};
const METRIC_ALIASES = {
  g: 'g',
  gr: 'g',
  grama: 'g',
  kg: 'kg',
  quilo: 'kg',
  kilo: 'kg',
  quilograma: 'kg',
  ml: 'ml',
  mililitro: 'ml',
  l: 'l',
  lt: 'l',
  litro: 'l',
};
const HOUSEHOLD_UNITS = new Set([
  'colher de sopa',
  'colher de cha',
  'colher de sobremesa',
  'colher de cafe',
  'colher de servir',
  'colher',
  'xicara',
  'copo',
  'lata',
  'fatia',
  'unidade',
  'porcao',
  'prato',
  'concha',
  'escumadeira',
  'pedaco',
  'bife',
  'file',
  'gomo',
  'dente',
  'pegador',
  'bola',
  'punhado',
  'taca',
  'garrafa',
  'pacote',
  'pote',
  'espetinho',
  'barra',
  'saco',
  'x',
]);

// Rough measures (ml, or g for spoons) used ONLY when the food has no matching serving.
// They are flagged `approximate`: a spoon of rice weighs more than a spoon of water.
const GENERIC_MEASURES = {
  'colher de sopa': 15,
  'colher de sobremesa': 10,
  'colher de cha': 5,
  'colher de cafe': 2,
  colher: 15,
  xicara: 200,
  copo: 200,
  lata: 350,
};

// Reads one unit at tokens[i...]. Returns { key, length } or null.
function matchUnit(tokens, i) {
  const first = tokens[i];
  if (first === undefined) return null;

  if (tokens[i + 1] === 'de' && tokens[i + 2] !== undefined) {
    const phrase = `${singular(first)} de ${tokens[i + 2]}`;
    if (HOUSEHOLD_UNITS.has(phrase)) return { key: phrase, length: 3 };
  }
  if (first in METRIC_ALIASES || singular(first) in METRIC_ALIASES) {
    return { key: METRIC_ALIASES[first] ?? METRIC_ALIASES[singular(first)], length: 1 };
  }
  const one = singular(first);
  if (HOUSEHOLD_UNITS.has(one)) return { key: one, length: 1 };
  return null;
}

const ARTICLES = new Set(['de', 'do', 'da', 'dos', 'das']);

// "2 colheres de sopa de arroz" -> { amount: 2, unit: 'colher de sopa', rest: 'arroz' }
// "200g de arroz" / "arroz 200 g" / "2 ovos" (no unit) / "arroz" (no quantity) are all handled.
export function parseQuantity(part) {
  const tokens = String(part).split(' ').filter(Boolean);
  let amount = null;
  let unit = null;
  let next = 0;

  const lead = tokens[0]?.match(/^(\d+(?:\.\d+)?)([a-z]*)$/);
  if (lead) {
    amount = Number(lead[1]);
    next = 1;
    const glued = lead[2]; // "200g", "500ml", "2x"
    if (glued) {
      const hit = matchUnit([glued], 0);
      if (hit) unit = hit.key;
      else tokens.splice(1, 0, glued); // "2ovos": the letters belong to the food name
    }
    if (unit === null) {
      const hit = matchUnit(tokens, next);
      if (hit) {
        unit = hit.key;
        next += hit.length;
      }
    }
  } else {
    // trailing quantity: "arroz 200g" / "arroz 200 g"
    const last = tokens.at(-1)?.match(/^(\d+(?:\.\d+)?)(g|gr|kg|ml|l)$/);
    const penultimate = tokens.at(-2)?.match(/^(\d+(?:\.\d+)?)$/);
    if (last && tokens.length > 1) {
      return {
        amount: Number(last[1]),
        unit: METRIC_ALIASES[last[2]],
        rest: tokens.slice(0, -1).join(' '),
      };
    }
    if (penultimate && tokens.length > 2) {
      const hit = matchUnit(tokens, tokens.length - 1);
      if (hit && hit.key in METRIC) {
        return {
          amount: Number(penultimate[1]),
          unit: hit.key,
          rest: tokens.slice(0, -2).join(' '),
        };
      }
    }
  }

  if (ARTICLES.has(tokens[next])) next += 1;
  return { amount, unit, rest: tokens.slice(next).join(' ') };
}

// ─── Quantity -> grams / ml of the chosen food ──────────────────────────────────
const round1 = (n) => Math.round(n * 10) / 10;

function labelMatches(unit, servingLabel) {
  const label = normalizeText(servingLabel);
  if (label === unit || label.startsWith(`${unit} `)) return true;
  return unit === 'colher' && label.startsWith('colher');
}

const needs = (food, reason) => ({
  value: null,
  unit: food.base_unit,
  source: null,
  approximate: false,
  defaulted: false,
  needs_quantity: true,
  reason,
});

// Result: { value (g or ml, of food.base_unit), unit, source, approximate, defaulted }
// or { needs_quantity: true, reason } when the quantity cannot be worked out safely.
// source: metric | servings | default_serving | generic_measure | assumed_grams
export function resolveQuantity({ amount, unit }, food) {
  const make = (value, source, extra = {}) => ({
    value: round1(value),
    unit: food.base_unit,
    source,
    approximate: false,
    defaulted: false,
    ...extra,
  });

  if (amount === null) {
    return food.serving_size
      ? make(food.serving_size, 'default_serving', { defaulted: true })
      : needs(food, 'no_quantity');
  }
  if (!(amount > 0)) return needs(food, 'invalid_amount');

  if (unit in METRIC) {
    const { kind, factor } = METRIC[unit];
    const crossesKind =
      (kind === 'mass' && food.base_unit === 'ml') || (kind === 'volume' && food.base_unit === 'g');
    return make(amount * factor, 'metric', { approximate: crossesKind });
  }

  if (unit === null || unit === 'x') {
    // "200 arroz" is far more likely grams than 200 servings
    if (unit === null && amount > 20) return make(amount, 'assumed_grams', { approximate: true });
    return food.serving_size
      ? make(amount * food.serving_size, 'servings')
      : needs(food, 'no_serving');
  }

  if (food.serving_size && food.serving_label && labelMatches(unit, food.serving_label)) {
    return make(amount * food.serving_size, 'servings');
  }
  if ((unit === 'unidade' || unit === 'porcao') && food.serving_size) {
    return make(amount * food.serving_size, 'servings', { approximate: true });
  }
  const generic = GENERIC_MEASURES[unit];
  if (generic && (food.base_unit === 'ml' || unit.startsWith('colher'))) {
    return make(amount * generic, 'generic_measure', { approximate: true });
  }
  return needs(food, 'unit_not_applicable');
}
