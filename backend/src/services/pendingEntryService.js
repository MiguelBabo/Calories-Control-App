import { normalizeText } from '../utils/normalize.js';
import { parseQuantity, resolveQuantity, singularizeText } from '../utils/quantity.js';

const WORKER_USER = 'system:pending-worker'; // its own AI rate-limit bucket
const RESOLVED = new Set(['matched', 'created']);
const round1 = (n) => Math.round(n * 10) / 10;

// Retries the entries that were waiting for the AI ("esperar o Gemini voltar"):
//   - nothing is called while the AI is known to be down (the breaker of aiFoodService);
//   - at most `maxPerTick` entries per run, so the shared free quota is never burned;
//   - entries asking for the same food are resolved with ONE lookup;
//   - a food that cannot be resolved without the user (typo, not a food...) becomes "failed" so
//     the person decides; one that keeps hitting transient errors is retried with backoff and
//     finally "failed" too (after maxAttempts or maxAgeHours).
export function createPendingEntryService({
  entryRepository,
  mealParserService,
  aiFoodService,
  now = () => new Date(),
  maxPerTick = 3,
  maxAttempts = 20,
  maxAgeHours = 48,
  leaseSeconds = 120,
}) {
  const backoffSeconds = (attempts) => Math.min(30 * 2 ** attempts, 30 * 60);

  // What the parser found for the text -> what to do with the entries that asked for it.
  function classify(items) {
    if (items.length === 0) return { type: 'failed', code: 'INVALID' };
    if (items.every((i) => RESOLVED.has(i.status) && i.food)) return { type: 'resolved', items };

    const down = items.find((i) => i.status === 'ai_unavailable');
    if (down)
      return { type: 'retry', code: down.error?.code, details: down.error?.details ?? null };
    if (items.some((i) => i.status === 'error')) return { type: 'retry', code: 'AI_BAD_RESPONSE' };

    const bad = items.find((i) => !RESOLVED.has(i.status));
    const code =
      {
        not_food: 'NOT_A_FOOD',
        typo: 'NEEDS_CONFIRMATION',
        ambiguous: 'NEEDS_CONFIRMATION',
        invalid: 'INVALID',
      }[bad.status] ??
      (bad.warnings?.includes('ai_not_configured') ? 'AI_NOT_CONFIGURED' : 'NOT_FOUND');
    return { type: 'failed', code };
  }

  const clearedWait = {
    pending_text: null,
    next_attempt_at: null,
    attempts: 0,
    wait_kind: null,
    wait_estimated: false,
    last_error: null,
  };

  // The food snapshot + quantity of one resolved item (needs_quantity if it cannot be worked out).
  function resolvedFields(food, quantityInfo) {
    const quantity = quantityInfo.needs_quantity ? null : quantityInfo.value;
    return {
      food_id: food.id,
      food_name: food.name,
      base_unit: food.base_unit,
      kcal_per_100: food.kcal_per_100,
      quantity,
      kcal_total: quantity === null ? null : round1((quantity * food.kcal_per_100) / 100),
      status: quantity === null ? 'needs_quantity' : 'ready',
      ...clearedWait,
    };
  }

  async function resolveEntry(entry, items) {
    // One food: honour the quantity the person typed ("200g de quinoa").
    // Several (the AI said it was a combination): each part gets its own default quantity.
    const quantities =
      items.length === 1
        ? [resolveQuantity(parseQuantity(entry.pending_text), items[0].food)]
        : items.map((i) => i.quantity);

    const [first, ...others] = items.map((item, i) => resolvedFields(item.food, quantities[i]));
    await entryRepository.updateById(entry.id, first);
    if (others.length > 0) {
      await entryRepository.insertRaw(
        others.map((fields, i) => ({
          ...fields,
          user_id: entry.user_id,
          meal_type: entry.meal_type,
          consumed_on: entry.consumed_on,
          raw_text: entry.raw_text,
          position: i + 1,
        })),
      );
    }
  }

  async function giveUpOrRetry(entry, outcome, t) {
    const attempts = entry.attempts + 1;
    const ageHours = (t.getTime() - new Date(entry.created_at).getTime()) / 3_600_000;

    if (outcome.type === 'failed' || attempts >= maxAttempts || ageHours > maxAgeHours) {
      await entryRepository.updateById(entry.id, {
        status: 'failed',
        attempts,
        next_attempt_at: null,
        last_error: outcome.type === 'failed' ? outcome.code : 'GAVE_UP',
      });
      return 'failed';
    }

    // Transient problem: come back when the AI says it will be back, else back off.
    const details = outcome.details;
    const next = details?.retry_at
      ? new Date(details.retry_at)
      : new Date(t.getTime() + backoffSeconds(attempts) * 1000);
    await entryRepository.updateById(entry.id, {
      attempts,
      next_attempt_at: next,
      wait_kind: details?.kind ?? 'unavailable',
      wait_estimated: details?.estimated ?? true,
      last_error: outcome.code ?? null,
    });
    return 'retry';
  }

  return {
    // One pass of the worker.
    async runOnce() {
      const ai = aiFoodService.status();
      if (!ai.configured) return { skipped: 'ai_not_configured' };
      if (!ai.available) return { skipped: 'ai_unavailable', retry_at: ai.retry_at };

      const t = now();
      const due = await entryRepository.claimDue({ limit: maxPerTick, now: t, leaseSeconds });
      const result = { claimed: due.length, resolved: 0, retry: 0, failed: 0 };

      const byFood = new Map();
      for (const entry of due) {
        // "cadeira" and "cadeiras" are the same food: one lookup for both
        const key = singularizeText(normalizeText(parseQuantity(entry.pending_text).rest));
        byFood.set(key, [...(byFood.get(key) ?? []), entry]);
      }

      for (const entries of byFood.values()) {
        const { rest } = parseQuantity(entries[0].pending_text);
        let outcome;
        try {
          outcome = classify(await mealParserService.resolveText(rest, WORKER_USER));
        } catch (err) {
          console.error('Pending entry worker: unexpected error:', err.message);
          outcome = { type: 'retry', code: 'UNEXPECTED' };
        }

        for (const entry of entries) {
          if (outcome.type === 'resolved') {
            await resolveEntry(entry, outcome.items);
            result.resolved += 1;
          } else {
            result[await giveUpOrRetry(entry, outcome, t)] += 1;
          }
        }
      }
      return result;
    },
  };
}
