import { MEAL_TYPES } from '../domain/mealTypes.js';
import { AppError } from '../middlewares/errorHandler.js';
import { addDays, todayIn } from '../utils/dates.js';

const OLDEST_DATE = '2020-01-01';
const round1 = (n) => Math.round(n * 10) / 10;

// Calories are ALWAYS computed here from the food: the client never sends them.
const kcalFor = (quantity, kcalPer100) => round1((quantity * kcalPer100) / 100);

export function createEntryService({
  entryRepository,
  foodRepository,
  timezone,
  now = () => new Date(),
}) {
  const today = () => todayIn(timezone, now());

  // A day ahead is allowed (the family's "tomorrow" may already be tomorrow elsewhere); further
  // than that, or before the app existed, is almost surely a typo.
  function assertAllowedDate(date) {
    if (date > addDays(today(), 1)) {
      throw new AppError('Essa data está no futuro.', 422, 'DATE_IN_THE_FUTURE');
    }
    if (date < OLDEST_DATE) {
      throw new AppError('Essa data é antiga demais.', 422, 'DATE_TOO_OLD');
    }
  }

  function buildDay(date, entries) {
    const meals = MEAL_TYPES.map((mealType) => {
      const list = entries.filter((e) => e.meal_type === mealType);
      return {
        meal_type: mealType,
        kcal: round1(list.reduce((sum, e) => sum + e.kcal_total, 0)),
        entries: list,
      };
    }).filter((meal) => meal.entries.length > 0);

    return {
      date,
      total_kcal: round1(entries.reduce((sum, e) => sum + e.kcal_total, 0)),
      entries_count: entries.length,
      meals,
    };
  }

  async function getDay(userId, date = today()) {
    return buildDay(date, await entryRepository.listByDay(userId, date));
  }

  const snapshotOf = (food) => ({
    food_id: food.id,
    food_name: food.name,
    base_unit: food.base_unit,
    kcal_per_100: food.kcal_per_100,
  });

  async function loadFoods(foodIds) {
    const ids = [...new Set(foodIds)];
    const foods = await foodRepository.findManyByIds(ids);
    const byId = new Map(foods.map((f) => [f.id, f]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new AppError('Alimento não encontrado.', 422, 'FOOD_NOT_FOUND', { food_ids: missing });
    }
    return byId;
  }

  return {
    getDay,

    // Saves one or more items of ONE meal (what POST /meals/parse returned, after the user
    // confirmed it). All or nothing.
    async create(
      userId,
      { meal_type: mealType, consumed_on: consumedOn, raw_text: rawText, items },
    ) {
      const date = consumedOn ?? today();
      assertAllowedDate(date);
      const foods = await loadFoods(items.map((i) => i.food_id));

      const rows = items.map((item) => {
        const food = foods.get(item.food_id);
        const quantity = round1(item.quantity);
        return {
          ...snapshotOf(food),
          quantity,
          kcal_total: kcalFor(quantity, food.kcal_per_100),
          meal_type: mealType,
          consumed_on: date,
          raw_text: rawText ?? null,
        };
      });

      const entries = await entryRepository.createMany(userId, rows);
      return { entries, day: await getDay(userId, date) };
    },

    // Changing the quantity keeps the energy the entry was logged with (the snapshot), so the
    // history stays consistent even if an admin corrected the food in the meantime. Swapping the
    // food (e.g. "cru" -> "cozido") takes a NEW snapshot.
    async update(userId, id, patch) {
      const entry = await entryRepository.findOwned(userId, id);
      if (!entry) throw new AppError('Lançamento não encontrado.', 404, 'ENTRY_NOT_FOUND');

      let snapshot = {
        food_id: entry.food_id,
        food_name: entry.food_name,
        base_unit: entry.base_unit,
        kcal_per_100: entry.kcal_per_100,
      };

      if (patch.food_id !== undefined && patch.food_id !== entry.food_id) {
        const food = (await loadFoods([patch.food_id])).get(patch.food_id);
        if (food.base_unit !== entry.base_unit && patch.quantity === undefined) {
          throw new AppError(
            'O novo alimento usa outra unidade (g/ml): informe a quantidade.',
            422,
            'QUANTITY_REQUIRED',
          );
        }
        snapshot = snapshotOf(food);
      }

      if (patch.consumed_on !== undefined) assertAllowedDate(patch.consumed_on);

      const quantity = round1(patch.quantity ?? entry.quantity);
      const updated = await entryRepository.update(userId, id, {
        ...snapshot,
        quantity,
        kcal_total: kcalFor(quantity, snapshot.kcal_per_100),
        meal_type: patch.meal_type ?? entry.meal_type,
        consumed_on: patch.consumed_on ?? entry.consumed_on,
      });

      return { entry: updated, day: await getDay(userId, updated.consumed_on) };
    },

    async remove(userId, id) {
      const entry = await entryRepository.findOwned(userId, id);
      if (!entry) throw new AppError('Lançamento não encontrado.', 404, 'ENTRY_NOT_FOUND');
      await entryRepository.remove(userId, id);
      return { day: await getDay(userId, entry.consumed_on) };
    },
  };
}
