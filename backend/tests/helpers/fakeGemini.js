// A stand-in for the Gemini client: tests NEVER call the real API.
export function createFakeGemini(impl = async () => aiAnswer()) {
  const calls = []; // the food names it was asked about
  const contexts = []; // the optional context sent with each call (preparation, baseName, nearbyBases)
  return {
    calls,
    contexts,
    model: 'fake-model',
    async lookupFood(name, context = {}) {
      calls.push(name);
      contexts.push(context);
      return impl(name, calls.length, context);
    },
  };
}

// What the real client returns on success: { data, model, totalTokens }.
// Default: an INSEPARABLE preparation (a cake), the kind of food we do store.
export function aiAnswer(overrides = {}) {
  return {
    data: {
      is_food: true,
      kind: 'inseparable',
      canonical_name: 'Bolo de cenoura',
      base_name: 'Bolo de cenoura',
      preparation: '',
      aliases: ['carrot cake'],
      components: [],
      food_group: 'acucares_doces',
      kcal_per_100: 350,
      base_unit: 'g',
      serving_label: 'fatia',
      serving_size: 60,
      confidence: 'high',
      ...overrides,
    },
    model: 'fake-model',
    totalTokens: 100,
  };
}

// The model decided the text is several foods typed together.
export function aiCombination(components) {
  return aiAnswer({
    kind: 'combination',
    components,
    canonical_name: '',
    base_name: '',
    kcal_per_100: 0,
    serving_label: '',
    serving_size: 1,
  });
}

// A primary food (an isolated ingredient) with its base and preparation.
export function aiPrimary({ name, base, preparation = '', kcal = 150, group = 'aves', ...rest }) {
  return aiAnswer({
    kind: 'primary',
    canonical_name: name,
    base_name: base,
    preparation,
    food_group: group,
    kcal_per_100: kcal,
    serving_label: 'porção',
    serving_size: 100,
    aliases: [],
    ...rest,
  });
}
