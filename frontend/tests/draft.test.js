import { describe, expect, it } from 'vitest';
import {
  buildEntriesBody,
  canSave,
  defaultMeal,
  toDrafts,
  totalKcal,
  withFood,
} from '../src/lib/draft.js';

const food = (over = {}) => ({
  id: 'f1',
  name: 'Ovo, cozido',
  kcal_per_100: 146,
  base_unit: 'g',
  ...over,
});
const item = (over = {}) => ({
  text: 'ovo',
  status: 'matched',
  food: food(),
  alternatives: [],
  preparations: [],
  needs_confirmation: false,
  warnings: [],
  quantity: { value: 100, unit: 'g' },
  kcal: 146,
  ...over,
});
const parsed = (...items) => ({ text: 'x', items });

describe('toDrafts', () => {
  it('a clean match is ready and counts calories', () => {
    const d = toDrafts(parsed(item()));
    expect(d[0]).toMatchObject({ kind: 'food', confirmed: true, quantity: 100 });
    expect(canSave(d)).toBe(true);
    expect(totalKcal(d)).toBe(146);
  });
  it('typo/ambiguous needs the person to pick, with the candidates deduplicated', () => {
    const [d] = toDrafts(
      parsed(
        item({
          status: 'typo',
          needs_confirmation: true,
          alternatives: [food(), food({ id: 'f2', name: 'Feijão' })],
        }),
      ),
    );
    expect(d.confirmed).toBe(false);
    expect(d.choices.map((c) => c.id)).toEqual(['f1', 'f2']);
    expect(canSave([d])).toBe(false);
    expect(canSave([withFood(d, food({ id: 'f2' }))])).toBe(true);
  });
  it('a missing quantity blocks saving until typed', () => {
    const [d] = toDrafts(parsed(item({ quantity: { value: null, needs_quantity: true } })));
    expect(d.quantity).toBeNull();
    expect(canSave([d])).toBe(false);
    expect(canSave([{ ...d, quantity: 50 }])).toBe(true);
  });
  it('AI unavailable becomes a wait item; unknown foods block until removed', () => {
    const drafts = toDrafts(
      parsed(
        item({ status: 'ai_unavailable', food: null }),
        item({ status: 'unknown', food: null, text: 'xyz' }),
      ),
    );
    expect(drafts.map((d) => d.kind)).toEqual(['wait', 'blocked']);
    expect(canSave(drafts)).toBe(false);
    expect(canSave([drafts[0], { ...drafts[1], removed: true }])).toBe(true);
  });
  it('nothing to save when everything was removed', () => {
    expect(canSave([{ ...toDrafts(parsed(item()))[0], removed: true }])).toBe(false);
  });
  it('keeps only warnings the screen knows about', () => {
    const [d] = toDrafts(parsed(item({ warnings: ['quantity_approximate', 'from_combination'] })));
    expect(d.warnings).toEqual(['quantity_approximate']);
  });
});

describe('buildEntriesBody', () => {
  it('sends only ids and quantities (never calories) and waits as pending_text', () => {
    const drafts = toDrafts(
      parsed(
        item(),
        item({ status: 'ai_unavailable', food: null, text: 'quinoa' }),
        item({ text: 'removido' }),
      ),
    );
    drafts[2].removed = true;
    expect(buildEntriesBody('almoco', 'ovo e quinoa', drafts)).toEqual({
      meal_type: 'almoco',
      raw_text: 'ovo e quinoa',
      items: [{ food_id: 'f1', quantity: 100 }, { pending_text: 'quinoa' }],
    });
  });
});

describe('defaultMeal', () => {
  it('suggests the meal by the hour in Sao Paulo', () => {
    expect(defaultMeal(new Date('2026-12-15T10:00:00Z'))).toBe('cafe_da_manha'); // 07h
    expect(defaultMeal(new Date('2026-12-15T15:00:00Z'))).toBe('almoco'); // 12h
    expect(defaultMeal(new Date('2026-12-15T20:00:00Z'))).toBe('lanche'); // 17h
    expect(defaultMeal(new Date('2026-12-15T23:00:00Z'))).toBe('jantar'); // 20h
    expect(defaultMeal(new Date('2026-12-16T03:00:00Z'))).toBe('ceia'); // 00h
  });
});
