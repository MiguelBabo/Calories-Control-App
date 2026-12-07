import { normalizePreparation } from '../../src/utils/preparation.js';

// Estimates have plain names ("Macarrão cozido", "Bacon frito"): a trailing preparation word is
// split off. TACO names are handled by deriveBaseAndPreparation (comma separated).
export function deriveFromPlainName(name) {
  const words = name.split(' ');
  const preparation = words.length > 1 ? normalizePreparation(words.at(-1)) : null;
  return preparation
    ? { base: words.slice(0, -1).join(' '), preparation }
    : { base: name, preparation: null };
}

// Which preparation a person means when they just say "frango" or "arroz".
// null = the food has no preparation in its name (already "as eaten"), so it comes first.
const PROTEIN_GROUPS = new Set([
  'carne_bovina',
  'carne_suina',
  'aves',
  'peixes_frutos_do_mar',
  'embutidos',
]);
const ORDERS = {
  protein: [null, 'grelhado', 'assado', 'cozido', 'refogado', 'frito', 'à milanesa', 'cru'],
  fruit: [null, 'cru', 'cozido', 'assado', 'grelhado', 'refogado', 'frito', 'à milanesa'],
  other: [null, 'cozido', 'refogado', 'grelhado', 'assado', 'frito', 'à milanesa', 'cru'],
};

function orderFor(group) {
  if (PROTEIN_GROUPS.has(group)) return ORDERS.protein;
  return group === 'frutas' ? ORDERS.fruit : ORDERS.other;
}

// Marks exactly ONE row per base as the default preparation. The hand-curated (is_common) rows
// win, because they were chosen as the typical way each food is eaten; among them (or among all
// rows when none is curated) the preference order above decides.
export function assignDefaults(rows) {
  const byBase = new Map();
  rows.forEach((row, index) => {
    const list = byBase.get(row.base_name) ?? [];
    list.push({ row, index });
    byBase.set(row.base_name, list);
  });

  for (const members of byBase.values()) {
    const curated = members.filter((m) => m.row.is_common);
    const pool = curated.length > 0 ? curated : members;
    const order = orderFor(pool[0].row.food_group);
    const rank = (m) => {
      const at = order.indexOf(m.row.preparation);
      return at === -1 ? order.length : at;
    };
    const winner = [...pool].sort((a, b) => rank(a) - rank(b) || a.index - b.index)[0];
    members.forEach((m) => {
      m.row.is_default = m === winner;
    });
  }
}
