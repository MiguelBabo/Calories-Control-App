import { normalizeText } from '../../src/utils/normalize.js';

// Maps a TACO row (category + name) to our own classification. Used for the foods that are not in
// the hand-curated list. It is keyword based, so it is an approximation: the result is listed in
// docs/TACO_ANOMALIES.md for review, and an admin can fix any group later.

const has = (text, re) => re.test(text);

export function classifyTaco({ category, name }) {
  const n = normalizeText(name); // lowercase, no accents/punctuation
  let group;
  let type = 'simple';
  let unit = 'g';

  switch (category) {
    case 'Cereais e derivados':
      group = 'cereais_massas';
      if (has(n, /^(pao|torrada|biscoito|bolo)\b/)) group = 'paes_biscoitos';
      if (has(n, /^(pastel|coxinha|empada)\b/)) {
        group = 'lanches_fast_food';
        type = 'composite';
      }
      break;
    case 'Verduras, hortaliças e derivados':
      group = 'verduras_legumes';
      if (has(n, /^(batata|mandioca|inhame|cara|polvilho|fecula|farinha|nhoque)\b/)) {
        group = 'tuberculos_raizes';
      }
      if (has(n, /^(pao|biscoito)\b/)) group = 'paes_biscoitos';
      if (has(n, /^tomate (molho|extrato|pure)\b/)) group = 'molhos_condimentos';
      if (has(n, /\bfarofa\b/)) type = 'composite';
      break;
    case 'Frutas e derivados':
      group = 'frutas';
      if (has(n, /\bsuco\b/)) {
        group = 'bebidas';
        unit = 'ml';
      }
      break;
    case 'Gorduras e óleos':
      group = 'gorduras_oleos';
      break;
    case 'Pescados e frutos do mar':
      group = 'peixes_frutos_do_mar';
      if (has(n, /(farinha de trigo|empanad|escabeche|molho)/)) type = 'composite';
      break;
    case 'Carnes e derivados':
      if (has(n, /^(frango|peru)\b/)) group = 'aves';
      else if (has(n, /^porco\b/)) group = 'carne_suina';
      else if (has(n, /^(apresuntado|mortadela|presunto|salame|linguica|toucinho)\b/)) {
        group = 'embutidos';
      } else if (has(n, /^caldo\b/)) group = 'molhos_condimentos';
      else if (has(n, /^(coxinha|croquete|empada|quibe)\b/)) {
        group = 'lanches_fast_food';
        type = 'composite';
      } else group = 'carne_bovina';
      if (has(n, /(milanesa|almondega|empanad)/)) type = 'composite';
      break;
    case 'Leite e derivados':
      group = 'laticinios';
      // Fluid milks and drinkable dairy are measured in ml; powders, condensed and cheese in g.
      if (has(n, /^(leite|bebida lactea)\b/) && !has(n, /\b(po|condensado)\b/)) unit = 'ml';
      break;
    case 'Bebidas (alcoólicas e não alcoólicas)':
      group = 'bebidas';
      unit = 'ml';
      break;
    case 'Ovos e derivados':
      group = 'ovos';
      if (has(n, /^omelete\b/)) type = 'composite';
      break;
    case 'Produtos açucarados':
      group = 'acucares_doces';
      break;
    case 'Miscelâneas':
      group = has(n, /^(cafe|capuccino)\b/) ? 'bebidas' : 'molhos_condimentos';
      if (has(n, /^gelatina\b/)) group = 'acucares_doces';
      break;
    case 'Outros alimentos industrializados':
      group = has(n, /^chantilly\b/) ? 'acucares_doces' : 'molhos_condimentos';
      break;
    case 'Alimentos preparados':
      group = 'pratos_preparados';
      type = 'composite';
      break;
    case 'Leguminosas e derivados':
      group = 'leguminosas';
      if (has(n, /^(amendoim)\b/)) group = 'oleaginosas_sementes';
      if (has(n, /^(pacoca|pe de moleque)\b/)) group = 'acucares_doces';
      if (has(n, /^soja extrato soluvel natural fluido\b/)) {
        group = 'bebidas';
        unit = 'ml';
      }
      break;
    case 'Nozes e sementes':
      group = 'oleaginosas_sementes';
      break;
    default:
      throw new Error(`Unknown TACO category: "${category}" (${name})`);
  }

  return { group, type, unit };
}

// Sanity check of the published energy against the macronutrients (Atwater: 4 kcal/g protein
// and carbohydrate, 9 kcal/g fat). Flags rows where they disagree a lot, so a human can check
// whether the problem is in the source or just a known effect (e.g. alcohol in beer).
export function energyCheck({ kcal, protein, lipids, carbs }) {
  if (kcal === null || protein === null || lipids === null || carbs === null) {
    return { flagged: false, atwater: null };
  }
  const atwater = Math.round(4 * protein + 9 * lipids + 4 * carbs);
  const diff = Math.abs(kcal - atwater);
  return { flagged: diff > 15 && diff / Math.max(kcal, 10) > 0.15, atwater };
}
