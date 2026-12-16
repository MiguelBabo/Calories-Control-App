import { kcalOf } from './format.js';

// POST /meals/parse -> editable drafts for the confirmation screen.
// kind: 'food' (has a food, needs quantity/confirmation), 'wait' (the AI was down: wait for it),
//       'blocked' (nothing usable: the person removes it or types the calories).
const USABLE = ['matched', 'created', 'ambiguous', 'typo', 'missing_preparation'];

const BLOCKED_TEXT = {
  not_food: 'Isso não parece um alimento.',
  unknown: 'Não encontrei esse alimento.',
  invalid: 'Não entendi esse trecho.',
  error: 'Não consegui analisar esse item.',
};

export const WARNING_TEXT = {
  quantity_approximate: 'quantidade aproximada',
  quantity_defaulted: '1 porção (ajuste)',
  unverified_ai_value: 'valor da IA, em revisão',
  estimated_value: 'valor estimado',
};

function dedupe(foods) {
  const seen = new Set();
  return foods.filter((f) => f?.id && !seen.has(f.id) && seen.add(f.id));
}

export function toDrafts(parsed) {
  return parsed.items.map((item, key) => {
    const base = {
      key,
      text: item.text,
      removed: false,
      warnings: (item.warnings ?? []).filter((w) => WARNING_TEXT[w]),
      food: null,
      choices: [],
      preparations: [],
      quantity: null,
      confirmed: true,
    };
    if (item.status === 'ai_unavailable')
      return { ...base, kind: 'wait', message: 'A IA está indisponível.' };
    if (item.food && USABLE.includes(item.status)) {
      return {
        ...base,
        kind: 'food',
        food: item.food,
        preparations: item.preparations ?? [],
        choices: item.needs_confirmation ? dedupe([item.food, ...(item.alternatives ?? [])]) : [],
        confirmed: !item.needs_confirmation,
        quantity: item.quantity?.value ?? null,
      };
    }
    return { ...base, kind: 'blocked', message: BLOCKED_TEXT[item.status] ?? BLOCKED_TEXT.error };
  });
}

const active = (drafts) => drafts.filter((d) => !d.removed);
const isReady = (d) => d.kind === 'food' && d.confirmed && d.quantity > 0;

export function canSave(drafts) {
  const list = active(drafts);
  return list.length > 0 && list.every((d) => d.kind === 'wait' || isReady(d));
}

export function totalKcal(drafts) {
  return active(drafts)
    .filter(isReady)
    .reduce((sum, d) => sum + kcalOf(d.quantity, d.food.kcal_per_100), 0);
}

// The server recalculates every kcal: only ids and quantities travel.
export function buildEntriesBody(mealType, rawText, drafts) {
  return {
    meal_type: mealType,
    raw_text: rawText.slice(0, 300),
    items: active(drafts).map((d) =>
      d.kind === 'wait' ? { pending_text: d.text } : { food_id: d.food.id, quantity: d.quantity },
    ),
  };
}

// Swaps the food (another preparation, or the candidate the person picked), keeping the quantity.
export function withFood(draft, food) {
  return { ...draft, food: { ...draft.food, ...food }, confirmed: true };
}

export function defaultMeal(now = new Date()) {
  const hour =
    Number(
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        hour12: false,
        timeZone: 'America/Sao_Paulo',
      }).format(now),
    ) % 24;
  if (hour < 5) return 'ceia';
  if (hour < 10) return 'cafe_da_manha';
  if (hour < 15) return 'almoco';
  if (hour < 18) return 'lanche';
  if (hour < 22) return 'jantar';
  return 'ceia';
}
