import { MEAL_TYPES } from '../domain/mealTypes.js';
import { AppError } from '../middlewares/errorHandler.js';
import { addDays, todayIn } from '../utils/dates.js';
import { parseQuantity, prepareText, resolveQuantity } from '../utils/quantity.js';
import { hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { segmentPrepared } from './mealSegmenter.js';

const OLDEST_DATE = '2020-01-01';
const MAX_OPEN_PENDING = 20; // entries one person may leave waiting/stuck at once
const QUEUED_DELAY_SECONDS = 15; // first attempt when the AI is available but the user chose to wait
const round1 = (n) => Math.round(n * 10) / 10;

// Calories are ALWAYS computed here from the food: the client never sends them.
const kcalFor = (quantity, kcalPer100) => round1((quantity * kcalPer100) / 100);

// What an entry looks like once it is resolved (or when it has no food/wait state at all).
const CLEARED_WAIT = {
  pending_text: null,
  next_attempt_at: null,
  attempts: 0,
  wait_kind: null,
  wait_estimated: false,
  last_error: null,
};

export function createEntryService({
  entryRepository,
  foodRepository,
  foodDictionary,
  aiFoodService,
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

  // Adds the LIVE wait estimate to an entry that is waiting for the AI. While the AI is down, an
  // entry cannot be tried before the AI is expected back, so that is the time shown.
  function withWait(entry) {
    if (!entry.wait) return entry;
    const t = now().getTime();
    let next = entry.wait.next_attempt_at ? Date.parse(entry.wait.next_attempt_at) : t;
    let { kind, estimated } = entry.wait;

    const ai = aiFoodService.status();
    if (entry.status === 'pending' && ai.configured && !ai.available) {
      next = Math.max(next, Date.parse(ai.retry_at));
      kind = ai.kind;
      estimated = ai.estimated;
    }

    return {
      ...entry,
      wait: {
        ...entry.wait,
        kind,
        estimated,
        next_attempt_at: new Date(next).toISOString(),
        retry_after_seconds:
          entry.status === 'pending' ? Math.max(0, Math.ceil((next - t) / 1000)) : null,
      },
    };
  }

  // Only entries with calories count: waiting ones are shown but never added to the total.
  function buildDay(date, entries) {
    const shown = entries.map(withWait);
    const counted = shown.filter((e) => e.kcal_total !== null);
    const sum = (list) => round1(list.reduce((total, e) => total + e.kcal_total, 0));

    const meals = MEAL_TYPES.map((mealType) => ({
      meal_type: mealType,
      kcal: sum(counted.filter((e) => e.meal_type === mealType)),
      entries: shown.filter((e) => e.meal_type === mealType),
    })).filter((meal) => meal.entries.length > 0);

    const unresolved = shown.filter((e) => e.status !== 'ready').length;
    return {
      date,
      total_kcal: sum(counted),
      entries_count: shown.length,
      pending_count: unresolved,
      // false while something is waiting for the AI, for a quantity, or for the user
      complete: unresolved === 0,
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

  // ── entries that WAIT for the AI ("esperar o Gemini voltar") ───────────────────────────
  // The item is the `text` that POST /meals/parse returned for an `ai_unavailable` item.
  async function preparePendingText(text) {
    if (!aiFoodService.isConfigured) {
      throw new AppError(
        'A busca com IA não está configurada neste servidor.',
        503,
        'AI_NOT_CONFIGURED',
      );
    }
    await foodDictionary.ensureLoaded();
    const parts = segmentPrepared(prepareText(text), (t) => foodDictionary.isKnown(t));
    if (parts.length !== 1) {
      throw new AppError(
        'Envie um único alimento por item de espera.',
        400,
        'INVALID_PENDING_TEXT',
      );
    }
    const { rest } = parseQuantity(parts[0]);
    if (!hasLetters(rest) || looksSuspicious(rest)) {
      throw new AppError(
        'Esse texto não parece o nome de um alimento.',
        400,
        'INVALID_PENDING_TEXT',
      );
    }
    return parts[0];
  }

  // When it will be tried: as soon as the AI is expected back, or shortly if it is available.
  function firstAttempt() {
    const ai = aiFoodService.status();
    if (!ai.available) {
      return { at: new Date(ai.retry_at), kind: ai.kind, estimated: ai.estimated };
    }
    return {
      at: new Date(now().getTime() + QUEUED_DELAY_SECONDS * 1000),
      kind: 'queued',
      estimated: false,
    };
  }

  return {
    getDay,

    // Saves one or more items of ONE meal (what POST /meals/parse returned, after the user
    // confirmed it). Each item is either { food_id, quantity } or { pending_text } (wait for the
    // AI). All or nothing.
    async create(
      userId,
      { meal_type: mealType, consumed_on: consumedOn, raw_text: rawText, items },
    ) {
      const date = consumedOn ?? today();
      assertAllowedDate(date);

      const readyItems = items.filter((i) => i.food_id);
      const pendingItems = items.filter((i) => !i.food_id);
      const foods = await loadFoods(readyItems.map((i) => i.food_id));

      let pendingTexts = [];
      if (pendingItems.length > 0) {
        pendingTexts = await Promise.all(
          pendingItems.map((i) => preparePendingText(i.pending_text)),
        );
        const open = await entryRepository.countOpen(userId);
        if (open + pendingTexts.length > MAX_OPEN_PENDING) {
          throw new AppError(
            `Há itens demais esperando (máximo ${MAX_OPEN_PENDING}). Resolva ou apague alguns.`,
            422,
            'TOO_MANY_PENDING',
          );
        }
      }

      const common = { meal_type: mealType, consumed_on: date, raw_text: rawText ?? null };
      let pendingIndex = 0;
      const rows = items.map((item) => {
        if (item.food_id) {
          const food = foods.get(item.food_id);
          const quantity = round1(item.quantity);
          return {
            ...common,
            ...snapshotOf(food),
            quantity,
            kcal_total: kcalFor(quantity, food.kcal_per_100),
            status: 'ready',
            ...CLEARED_WAIT,
          };
        }
        const attempt = firstAttempt();
        return {
          ...common,
          food_id: null,
          food_name: null,
          base_unit: null,
          kcal_per_100: null,
          quantity: null,
          kcal_total: null,
          status: 'pending',
          pending_text: pendingTexts[pendingIndex++],
          next_attempt_at: attempt.at,
          attempts: 0,
          wait_kind: attempt.kind,
          wait_estimated: attempt.estimated,
          last_error: null,
        };
      });

      const entries = await entryRepository.createMany(userId, rows);
      return { entries: entries.map(withWait), day: await getDay(userId, date) };
    },

    // Edits an entry in any state:
    //  - ready: quantity keeps the energy the entry was logged with (the snapshot), so history
    //    stays consistent even if an admin corrected the food meanwhile; swapping the food
    //    ("cru" -> "cozido") takes a NEW snapshot;
    //  - pending / failed: picking a food (e.g. one typed in by hand) resolves it; the typed
    //    quantity is reused when the food can express it;
    //  - needs_quantity: giving the quantity makes it ready.
    async update(userId, id, patch) {
      const entry = await entryRepository.findOwned(userId, id);
      if (!entry) throw new AppError('Lançamento não encontrado.', 404, 'ENTRY_NOT_FOUND');

      const waiting = entry.status === 'pending' || entry.status === 'failed';
      // The food as the entry was logged (null while it still has no food).
      let snapshot = waiting
        ? null
        : {
            food_id: entry.food_id,
            food_name: entry.food_name,
            base_unit: entry.base_unit,
            kcal_per_100: entry.kcal_per_100,
          };
      let chosenFood = null;

      if (patch.food_id !== undefined && patch.food_id !== entry.food_id) {
        chosenFood = (await loadFoods([patch.food_id])).get(patch.food_id);
        const hadQuantity = entry.quantity !== null;
        if (
          snapshot &&
          hadQuantity &&
          chosenFood.base_unit !== snapshot.base_unit &&
          patch.quantity === undefined
        ) {
          throw new AppError(
            'O novo alimento usa outra unidade (g/ml): informe a quantidade.',
            422,
            'QUANTITY_REQUIRED',
          );
        }
        snapshot = snapshotOf(chosenFood);
      }

      if (patch.quantity !== undefined && !snapshot) {
        throw new AppError(
          'Escolha o alimento antes de informar a quantidade.',
          422,
          'ENTRY_NOT_RESOLVED',
        );
      }
      if (patch.consumed_on !== undefined) assertAllowedDate(patch.consumed_on);

      const fields = {
        meal_type: patch.meal_type ?? entry.meal_type,
        consumed_on: patch.consumed_on ?? entry.consumed_on,
      };

      if (snapshot) {
        let quantity = patch.quantity === undefined ? entry.quantity : round1(patch.quantity);
        if (quantity === null && entry.pending_text && chosenFood) {
          // the user typed "200g de quinoa" before: reuse it now that there is a food
          const resolved = resolveQuantity(parseQuantity(entry.pending_text), chosenFood);
          quantity = resolved.needs_quantity ? null : resolved.value;
        }
        Object.assign(fields, snapshot, CLEARED_WAIT, {
          quantity,
          kcal_total: quantity === null ? null : kcalFor(quantity, snapshot.kcal_per_100),
          status: quantity === null ? 'needs_quantity' : 'ready',
        });
      }

      const updated = await entryRepository.update(userId, id, fields);
      return { entry: withWait(updated), day: await getDay(userId, updated.consumed_on) };
    },

    // "Try again now" for an entry that is waiting or that the worker gave up on.
    async retry(userId, id) {
      const entry = await entryRepository.findOwned(userId, id);
      if (!entry) throw new AppError('Lançamento não encontrado.', 404, 'ENTRY_NOT_FOUND');
      if (entry.status !== 'pending' && entry.status !== 'failed') {
        throw new AppError('Esse lançamento não está esperando.', 422, 'NOT_WAITING');
      }
      const updated = await entryRepository.update(userId, id, {
        status: 'pending',
        attempts: 0,
        next_attempt_at: now(),
        wait_kind: 'queued',
        wait_estimated: false,
        last_error: null,
      });
      return { entry: withWait(updated), day: await getDay(userId, updated.consumed_on) };
    },

    async remove(userId, id) {
      const entry = await entryRepository.findOwned(userId, id);
      if (!entry) throw new AppError('Lançamento não encontrado.', 404, 'ENTRY_NOT_FOUND');
      await entryRepository.remove(userId, id);
      return { day: await getDay(userId, entry.consumed_on) };
    },
  };
}
