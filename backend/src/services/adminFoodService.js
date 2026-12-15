import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { splitKnownCombination } from './mealSegmenter.js';

const notFound = () => new AppError('Food not found', 404, 'FOOD_NOT_FOUND');
const dayOf = (date) => date.toISOString().slice(0, 10);

export function createAdminFoodService({
  adminFoodRepository: repo,
  foodDictionary,
  now = () => new Date(),
}) {
  // A name or alias that is really several foods must never enter the catalog (rule 12).
  // `ignoreFoodId` is not needed: the guard only looks at the NEW text.
  async function assertNotACombination(text) {
    await foodDictionary.ensureLoaded();
    const parts = splitKnownCombination(text, (t) => foodDictionary.isKnown(t));
    if (parts) {
      throw new AppError(
        'Isso parece mais de um alimento. Cadastre cada um separadamente.',
        422,
        'LOOKS_LIKE_A_MEAL',
        { items: parts },
      );
    }
  }

  function cleanText(text, max, code = 'INVALID_NAME') {
    const clean = cleanLabel(text, max);
    if (!hasLetters(clean) || looksSuspicious(clean)) {
      throw new AppError('Esse texto não parece o nome de um alimento.', 400, code);
    }
    return clean;
  }

  const review = (userId) => ({
    needs_review: false,
    reviewed_by: userId,
    reviewed_at: now(),
  });

  return {
    async list(query) {
      const normalizedQuery = query.q ? normalizeText(query.q) : null;
      // "%%" or "..." normalize to nothing: silently listing everything would be misleading
      if (query.q && normalizedQuery.length < 2) {
        throw new AppError(
          'Search must contain at least 2 letters or digits',
          400,
          'INVALID_QUERY',
        );
      }
      return repo.list({
        review: query.review,
        normalizedQuery,
        source: query.source,
        confidence: query.confidence,
        foodGroup: query.food_group,
        limit: query.limit,
        offset: query.offset,
      });
    },

    async get(id) {
      const food = await repo.findById(id);
      if (!food) throw notFound();
      return { food };
    },

    // Edits a food. Changing the energy value turns it into an admin-sourced value (with the
    // reference the admin typed) and closes the review. Entries already logged keep their
    // snapshot, so history never changes.
    async update(userId, id, body) {
      const caloriesChange = body.kcal_per_100 !== undefined;
      if (caloriesChange && !body.source_ref) {
        throw new AppError(
          'Informe a fonte do valor (source_ref) ao corrigir as calorias.',
          400,
          'SOURCE_REQUIRED',
        );
      }

      let displayName;
      if (body.name !== undefined) {
        displayName = cleanText(body.name, 100);
        displayName = displayName.charAt(0).toUpperCase() + displayName.slice(1);
      }

      const { changedNames } = await repo.transaction(async (trx) => {
        const current = await repo.lockById(trx, id);
        if (!current) throw notFound();

        const patch = {};
        let changedNames = false;

        if (displayName !== undefined && displayName !== current.name) {
          const normalized = normalizeText(displayName);
          if (normalized !== current.name_normalized) {
            const owner = await repo.findNameOwner(trx, normalized);
            if (owner && owner.id !== id) {
              throw new AppError('Já existe um alimento com esse nome.', 409, 'FOOD_EXISTS', {
                food: owner,
              });
            }
            await assertNotACombination(displayName);
          }
          patch.name = displayName;
          patch.name_normalized = normalized;
          changedNames = true;
          // a standalone food is its own base: the base follows the rename
          if (
            current.base_name === current.name &&
            (await repo.countOthersInBase(trx, current.base_name, id)) === 0
          ) {
            patch.base_name = displayName;
          }
        }

        if (caloriesChange) {
          const rounded = Math.round(body.kcal_per_100 * 10) / 10;
          if (rounded !== Number(current.kcal_per_100)) {
            patch.kcal_per_100 = rounded;
            patch.source = 'admin';
          }
        }
        for (const key of [
          'base_unit',
          'serving_label',
          'serving_size',
          'food_group',
          'is_common',
        ]) {
          if (body[key] !== undefined) patch[key] = body[key];
        }
        if (body.confidence !== undefined) patch.confidence = body.confidence;
        if (body.preparation !== undefined) patch.preparation = body.preparation;

        if (patch.source === 'admin' || body.source_ref !== undefined) {
          const was = `${Number(current.kcal_per_100)} kcal, fonte anterior: ${current.source}`;
          patch.source_ref =
            body.source_ref !== undefined
              ? `${body.source_ref} (ajustado por admin em ${dayOf(now())}; era ${was})`
              : current.source_ref;
        }
        // a person looked at it: the review is closed, whatever the change was
        Object.assign(patch, review(userId));

        try {
          await repo.update(trx, id, patch);
        } catch (err) {
          if (err.code === '23505') {
            throw new AppError(
              'Essa base já tem um alimento com esse preparo.',
              409,
              'PREPARATION_EXISTS',
            );
          }
          throw err;
        }
        return { changedNames };
      });

      if (changedNames) foodDictionary.invalidate();
      return this.get(id);
    },

    // "I looked at it, it is right": closes the review without changing any value.
    async approve(userId, id) {
      const done = await repo.transaction(async (trx) => {
        if (!(await repo.lockById(trx, id))) return false;
        await repo.update(trx, id, review(userId));
        return true;
      });
      if (!done) throw notFound();
      return this.get(id);
    },

    async makeDefault(id) {
      const done = await repo.transaction(async (trx) => {
        const food = await repo.lockById(trx, id);
        if (!food) return false;
        await repo.makeDefault(trx, id, food.base_name);
        return true;
      });
      if (!done) throw notFound();
      return this.get(id);
    },

    // History survives: meal_entries.food_id becomes null and the snapshot stays.
    async remove(id) {
      const found = await repo.transaction(async (trx) => {
        const food = await repo.lockById(trx, id);
        if (!food) return false;
        await repo.delete(trx, id);
        if (food.is_default) await repo.promoteDefault(trx, food.base_name);
        return true;
      });
      if (!found) throw notFound();
      foodDictionary.invalidate();
    },

    async addAlias(id, text) {
      const alias = cleanText(text, 100, 'INVALID_ALIAS');
      const normalized = normalizeText(alias);
      if (normalized.length < 2) {
        throw new AppError('Apelido muito curto.', 400, 'INVALID_ALIAS');
      }
      if (!(await repo.findById(id))) throw notFound();

      const { food, alias: existing } = await repo.findAliasOwner(normalized);
      if (food || existing) {
        throw new AppError('Esse nome ou apelido já pertence a um alimento.', 409, 'ALIAS_EXISTS', {
          food_id: food?.id ?? existing.food_id,
        });
      }
      await assertNotACombination(alias);

      const row = await repo.addAlias(id, alias, normalized);
      if (!row)
        throw new AppError('Esse nome ou apelido já pertence a um alimento.', 409, 'ALIAS_EXISTS');
      foodDictionary.invalidate();
      return { alias: row };
    },

    async removeAlias(id, aliasId) {
      if ((await repo.removeAlias(id, aliasId)) === 0) {
        throw new AppError('Alias not found', 404, 'ALIAS_NOT_FOUND');
      }
      foodDictionary.invalidate();
    },
  };
}
