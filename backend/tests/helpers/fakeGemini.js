// A stand-in for the Gemini client: tests NEVER call the real API.
export function createFakeGemini(impl = async () => aiAnswer()) {
  const calls = [];
  return {
    calls,
    model: 'fake-model',
    async lookupFood(name) {
      calls.push(name);
      return impl(name, calls.length);
    },
  };
}

// What the real client returns on success: { data, model, totalTokens }.
export function aiAnswer(overrides = {}) {
  return {
    data: {
      is_food: true,
      canonical_name: 'Bolo de cenoura',
      aliases: ['carrot cake'],
      food_type: 'composite',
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
