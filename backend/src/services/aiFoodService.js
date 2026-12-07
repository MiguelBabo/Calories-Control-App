import { AppError } from '../middlewares/errorHandler.js';
import { normalizeText } from '../utils/normalize.js';
import { cleanLabel, hasLetters, looksSuspicious } from '../utils/sanitize.js';
import { GeminiError } from './gemini/geminiError.js';
import { parseAiFood } from './aiFoodValidator.js';

const WINDOW_MS = 60_000;

// Turns a Gemini failure into an API error the front end can act on: it says WHY the AI is
// unavailable and HOW LONG to wait, so the UI can offer "wait" or "type the calories yourself".
function toAppError(err, now) {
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
  now = () => new Date(),
  perUserPerMinute = 6,
}) {
  const inFlight = new Map(); // normalized query -> Promise (share one call between identical requests)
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

  async function resolveUncached(label, normalized) {
    let answer;
    try {
      answer = await gemini.lookupFood(label);
    } catch (err) {
      throw toAppError(err, now);
    }

    const food = parseAiFood(answer.data);
    const day = now().toISOString().slice(0, 10);
    const sourceRef = `Gemini (${answer.model}) em ${day}; consulta: "${label}"`.slice(0, 255);

    // The user's own wording becomes an alias, so the SAME search never calls the AI again.
    const queryAlias = normalized === food.name_normalized ? [] : [label];
    const { id } = await foodRepository.createFromAi({
      food,
      sourceRef,
      aliases: [...queryAlias, ...food.aliases],
    });

    const { aliases: _aliases, ...saved } = await foodRepository.findById(id);
    return saved;
  }

  return {
    isConfigured: Boolean(gemini),

    // Asks the AI about `query`, validates and STORES the answer, then returns the saved food.
    async resolve(query, userId) {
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

      const pending = inFlight.get(normalized);
      if (pending) return pending;

      enforceUserLimit(userId);
      const promise = resolveUncached(label, normalized).finally(() => inFlight.delete(normalized));
      inFlight.set(normalized, promise);
      return promise;
    },
  };
}
