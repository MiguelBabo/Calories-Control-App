import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { GeminiError } from './gemini/geminiError.js';
import { parseAiFood } from './aiFoodValidator.js';
import { splitKnownCombination } from './mealSegmenter.js';

const WINDOW_MS = 60_000;
const NEARBY_BASES = 6;

// Turns a Gemini failure into an API error the front end can act on: it says WHY the AI is
// unavailable and HOW LONG to wait, so the UI can offer "wait" or "type the calories yourself".
export function toAppError(err, now = () => new Date()) {
  if (err instanceof AppError) return err;

  if (!(err instanceof GeminiError)) {
    console.error('Unexpected AI error:', err?.message);
    return new AppError('Erro inesperado ao consultar a IA.', 502, 'AI_BAD_RESPONSE');
  }

  const wait = (kind, message) => {
    const seconds = err.retryAfterSeconds;
    return new AppError(message, 503, 'AI_UNAVAILABLE', {
      kind,
      retry_after_seconds: seconds,
      retry_at: new Date(now().getTime() + seconds * 1000).toISOString(),
      estimated: err.estimated,
    });
  };

  switch (err.kind) {
    case 'RATE_LIMITED':
      return wait('rate_limited', 'A IA atingiu o limite por minuto. Tente de novo em instantes.');
    case 'QUOTA_EXHAUSTED':
      return wait(
        'quota_exhausted',
        'A cota diária gratuita da IA acabou. Ela volta à meia-noite (horário do Pacífico).',
      );
    case 'UNAVAILABLE':
      return wait('unavailable', 'A IA está fora do ar no momento.');
    case 'BAD_CONFIG':
      // Not the user's fault and not transient: log for the operator, keep the message generic.
      console.error(`AI misconfigured: ${err.message}`);
      return new AppError('A IA está mal configurada no servidor.', 503, 'AI_MISCONFIGURED');
    default:
      return new AppError(
        'Não consegui interpretar a resposta da IA. Tente de novo ou informe o valor manualmente.',
        502,
        'AI_BAD_RESPONSE',
      );
  }
}

export function createAiFoodService({
  gemini,
  foodRepository,
  foodDictionary,
  now = () => new Date(),
  perUserPerMinute = 6,
}) {
  const inFlight = new Map(); // request key -> Promise (share one call between identical requests)
  const callsByUser = new Map(); // user id -> timestamps (sliding window)

  // The Gemini key is shared by the whole family: one person cannot burn the quota alone.
  function enforceUserLimit(userId) {
    const t = now().getTime();
    const recent = (callsByUser.get(userId) ?? []).filter((at) => t - at < WINDOW_MS);
    if (recent.length >= perUserPerMinute) {
      const seconds = Math.ceil((WINDOW_MS - (t - recent[0])) / 1000);
      throw new AppError(
        'Muitas buscas com IA seguidas. Aguarde alguns segundos.',
        429,
        'AI_RATE_LIMITED',
        { retry_after_seconds: seconds },
      );
    }
    recent.push(t);
    callsByUser.set(userId, recent);
  }

  // Base foods that already exist and resemble the query: the model is told to reuse their exact
  // name, so "Peito de frango" does not become a second base next to "Frango, peito, sem pele".
  async function nearbyBases(normalized) {
    const ranked = await foodRepository.searchRanked(normalized, 12);
    return [...new Set(ranked.map((r) => r.food.base_name).filter(Boolean))].slice(0, NEARBY_BASES);
  }

  // Keeps ONE spelling per base: if the model's base matches an existing one (ignoring accents
  // and case), the existing spelling wins.
  async function canonicalBase(baseName) {
    const known = await foodRepository.listBaseNames();
    const wanted = normalizeText(baseName);
    return known.find((b) => normalizeText(b) === wanted) ?? baseName;
  }

  async function resolveUncached(label, normalized, { preparation, baseName }) {
    const context = { preparation, baseName, nearbyBases: await nearbyBases(normalized) };

    let answer;
    try {
      answer = await gemini.lookupFood(label, context);
    } catch (err) {
      throw toAppError(err, now);
    }

    const parsed = parseAiFood(answer.data);
    if (parsed.kind === 'combination') return { combination: parsed.components };

    // Backstop: the model called it a food, but its NAME is just known foods typed together
    // ("Arroz com frango"). Never store those. (Skipped when generating a preparation of an
    // existing base: the name is then built around that base.)
    if (!baseName) {
      await foodDictionary.ensureLoaded();
      const parts = splitKnownCombination(parsed.name, (t) => foodDictionary.isKnown(t));
      if (parts) return { combination: parts };
    }

    const food = {
      ...parsed,
      base_name: baseName ?? (await canonicalBase(parsed.base_name)),
      preparation: preparation ?? parsed.preparation,
    };
    const day = now().toISOString().slice(0, 10);
    const sourceRef = `Gemini (${answer.model}) em ${day}; consulta: "${label}"`.slice(0, 255);

    // The user's own wording becomes an alias, so the SAME search never calls the AI again.
    const queryAlias = normalized === food.name_normalized ? [] : [label];
    const { id } = await foodRepository.createFromAi({
      food,
      sourceRef,
      aliases: [...queryAlias, ...food.aliases],
    });
    foodDictionary.invalidate();

    const { aliases: _aliases, ...saved } = await foodRepository.findById(id);
    return { food: saved };
  }

  return {
    isConfigured: Boolean(gemini),

    // Asks the AI about ONE food. Returns { food } (validated and STORED) or, when the model (or
    // the backstop) decides it was really several foods, { combination: [names] } and stores
    // nothing. Optional: { preparation, baseName } = "generate this preparation of this base".
    async resolve(query, userId, { preparation = null, baseName = null } = {}) {
      if (!gemini) {
        throw new AppError(
          'A busca com IA não está configurada neste servidor.',
          503,
          'AI_NOT_CONFIGURED',
        );
      }

      const label = cleanLabel(query, 80);
      if (!hasLetters(label) || looksSuspicious(label)) {
        throw new AppError('Esse texto não parece o nome de um alimento.', 400, 'INVALID_QUERY');
      }
      const normalized = normalizeText(label);

      const key = `${normalized}|${preparation ?? ''}|${baseName ?? ''}`;
      const pending = inFlight.get(key);
      if (pending) return pending;

      enforceUserLimit(userId);
      const promise = resolveUncached(label, normalized, { preparation, baseName }).finally(() =>
        inFlight.delete(key),
      );
      inFlight.set(key, promise);
      return promise;
    },
  };
}
