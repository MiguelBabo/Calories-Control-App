import { describe, expect, it } from 'vitest';
import { parseQuantity, prepareText, resolveQuantity, singular } from '../src/utils/quantity.js';

describe('prepareText', () => {
  it.each([
    ['Arroz, Frango', 'arroz | frango'],
    ['arroz. frango', 'arroz | frango'],
    ['arroz.frango', 'arroz | frango'],
    ['arroz; frango', 'arroz | frango'],
    ['arroz + frango', 'arroz | frango'],
    ['arroz/frango', 'arroz | frango'],
    ['arroz\nfrango', 'arroz | frango'],
    ['arroz - frango', 'arroz | frango'],
    ['Feijão  Carioca!!', 'feijao carioca'],
    ['hot-dog', 'hot dog'],
  ])('separators and punctuation: %j', (input, expected) => {
    expect(prepareText(input)).toBe(expected);
  });

  it.each([
    ['0,5 kg de arroz', '0.5 kg de arroz'], // decimal comma is not a separator
    ['2.5 kg de arroz', '2.5 kg de arroz'], // nor is a decimal point
    ['duas bananas', '2 bananas'],
    ['meia banana', '0.5 banana'],
    ['meio abacate', '0.5 abacate'],
    ['1/2 banana', '0.5 banana'],
    ['3/4 xicara de leite', '0.75 xicara de leite'],
    ['1 e meia banana', '1.5 banana'],
    ['um e meio pao', '1.5 pao'],
    ['arroz c/ feijão', 'arroz com feijao'],
    ['arroz junto com feijão', 'arroz com feijao'],
  ])('numbers: %j', (input, expected) => {
    expect(prepareText(input)).toBe(expected);
  });

  it('is safe with empty or weird input', () => {
    expect(prepareText('')).toBe('');
    expect(prepareText(null)).toBe('');
    expect(prepareText(' , ; . ')).toBe('');
    expect(prepareText('<script>alert(1)</script>')).toBe('script alert 1 | script');
  });
});

describe('singular', () => {
  it.each([
    ['ovos', 'ovo'],
    ['bananas', 'banana'],
    ['colheres', 'colher'],
    ['feijoes', 'feijao'],
    ['paes', 'pao'],
    ['pasteis', 'pastel'],
    ['porcoes', 'porcao'],
    ['arroz', 'arroz'],
    ['pao', 'pao'],
    ['grama', 'grama'],
  ])('%s -> %s', (plural, expected) => {
    expect(singular(plural)).toBe(expected);
  });
});

describe('parseQuantity', () => {
  it.each([
    ['200g de arroz', { amount: 200, unit: 'g', rest: 'arroz' }],
    ['200 g de arroz', { amount: 200, unit: 'g', rest: 'arroz' }],
    ['200 gramas de arroz', { amount: 200, unit: 'g', rest: 'arroz' }],
    ['0.5 kg de arroz', { amount: 0.5, unit: 'kg', rest: 'arroz' }],
    ['1 quilo de arroz', { amount: 1, unit: 'kg', rest: 'arroz' }],
    ['300ml de suco', { amount: 300, unit: 'ml', rest: 'suco' }],
    ['1 litro de leite', { amount: 1, unit: 'l', rest: 'leite' }],
    ['2 colheres de sopa de arroz', { amount: 2, unit: 'colher de sopa', rest: 'arroz' }],
    ['1 colher de cha de acucar', { amount: 1, unit: 'colher de cha', rest: 'acucar' }],
    ['3 colheres de acucar', { amount: 3, unit: 'colher', rest: 'acucar' }],
    ['2 fatias de pizza', { amount: 2, unit: 'fatia', rest: 'pizza' }],
    ['1 copo de leite', { amount: 1, unit: 'copo', rest: 'leite' }],
    ['0.5 xicara de leite', { amount: 0.5, unit: 'xicara', rest: 'leite' }],
    ['1 dente de alho', { amount: 1, unit: 'dente', rest: 'alho' }],
    ['2 ovos', { amount: 2, unit: null, rest: 'ovos' }],
    ['2x ovo', { amount: 2, unit: 'x', rest: 'ovo' }],
    ['1.5 banana', { amount: 1.5, unit: null, rest: 'banana' }],
    ['arroz', { amount: null, unit: null, rest: 'arroz' }],
    ['arroz 200g', { amount: 200, unit: 'g', rest: 'arroz' }],
    ['frango 150 g', { amount: 150, unit: 'g', rest: 'frango' }],
    ['feijao carioca', { amount: null, unit: null, rest: 'feijao carioca' }],
  ])('%j', (input, expected) => {
    expect(parseQuantity(input)).toEqual(expected);
  });

  it('does not mistake a food that looks like a unit for one when there is no number', () => {
    expect(parseQuantity('file mignon')).toEqual({ amount: null, unit: null, rest: 'file mignon' });
    expect(parseQuantity('barra de cereal')).toEqual({
      amount: null,
      unit: null,
      rest: 'barra de cereal',
    });
  });

  it('keeps the letters of a glued word that is not a unit ("2ovos")', () => {
    expect(parseQuantity('2ovos')).toEqual({ amount: 2, unit: null, rest: 'ovos' });
  });
});

const food = (over = {}) => ({
  base_unit: 'g',
  serving_label: 'unidade',
  serving_size: 50,
  ...over,
});

describe('resolveQuantity', () => {
  it('uses grams and ml as typed', () => {
    expect(resolveQuantity({ amount: 200, unit: 'g' }, food())).toMatchObject({
      value: 200,
      source: 'metric',
      approximate: false,
    });
    expect(resolveQuantity({ amount: 0.5, unit: 'kg' }, food())).toMatchObject({ value: 500 });
    expect(resolveQuantity({ amount: 1, unit: 'l' }, food({ base_unit: 'ml' }))).toMatchObject({
      value: 1000,
      unit: 'ml',
    });
  });

  it('flags grams typed for a liquid (and ml for a solid) as approximate', () => {
    expect(resolveQuantity({ amount: 200, unit: 'g' }, food({ base_unit: 'ml' }))).toMatchObject({
      value: 200,
      approximate: true,
    });
    expect(resolveQuantity({ amount: 200, unit: 'ml' }, food())).toMatchObject({
      value: 200,
      approximate: true,
    });
  });

  it('counts servings when no unit is given ("2 ovos")', () => {
    expect(resolveQuantity({ amount: 2, unit: null }, food())).toMatchObject({
      value: 100,
      source: 'servings',
      approximate: false,
    });
    expect(resolveQuantity({ amount: 2, unit: 'x' }, food())).toMatchObject({ value: 100 });
  });

  it('reads a big bare number as grams ("200 arroz"), flagged', () => {
    expect(resolveQuantity({ amount: 200, unit: null }, food())).toMatchObject({
      value: 200,
      source: 'assumed_grams',
      approximate: true,
    });
  });

  it('matches the household unit to the food serving', () => {
    const pizza = food({ serving_label: 'fatia', serving_size: 110 });
    expect(resolveQuantity({ amount: 2, unit: 'fatia' }, pizza)).toMatchObject({
      value: 220,
      source: 'servings',
      approximate: false,
    });

    const cafe = food({ base_unit: 'ml', serving_label: 'xícara pequena', serving_size: 50 });
    expect(resolveQuantity({ amount: 1, unit: 'xicara' }, cafe)).toMatchObject({
      value: 50,
      source: 'servings',
    });

    const arroz = food({ serving_label: 'escumadeira', serving_size: 100 });
    expect(resolveQuantity({ amount: 2, unit: 'escumadeira' }, arroz)).toMatchObject({
      value: 200,
    });

    const acucar = food({ serving_label: 'colher de chá', serving_size: 5 });
    expect(resolveQuantity({ amount: 3, unit: 'colher de cha' }, acucar)).toMatchObject({
      value: 15,
      approximate: false,
    });
  });

  it('treats "unidade"/"porção" as servings even when the label differs, flagged', () => {
    const pizza = food({ serving_label: 'fatia', serving_size: 110 });
    expect(resolveQuantity({ amount: 2, unit: 'unidade' }, pizza)).toMatchObject({
      value: 220,
      approximate: true,
    });
  });

  it('falls back to rough generic measures, flagged approximate', () => {
    const leite = food({ base_unit: 'ml', serving_label: 'copo', serving_size: 200 });
    expect(resolveQuantity({ amount: 2, unit: 'colher de sopa' }, leite)).toMatchObject({
      value: 30,
      source: 'generic_measure',
      approximate: true,
    });
    const arroz = food({ serving_label: 'escumadeira', serving_size: 100 });
    expect(resolveQuantity({ amount: 3, unit: 'colher de sopa' }, arroz)).toMatchObject({
      value: 45,
      approximate: true,
    });
    const suco = food({ base_unit: 'ml', serving_label: 'caixinha', serving_size: 200 });
    expect(resolveQuantity({ amount: 2, unit: 'copo' }, suco)).toMatchObject({
      value: 400,
      approximate: true,
    });
  });

  it('defaults to ONE typical serving when no quantity is given, flagged', () => {
    expect(resolveQuantity({ amount: null, unit: null }, food())).toMatchObject({
      value: 50,
      source: 'default_serving',
      defaulted: true,
    });
  });

  it('asks for the quantity instead of guessing when it cannot be worked out', () => {
    const noServing = food({ serving_label: null, serving_size: null });
    expect(resolveQuantity({ amount: null, unit: null }, noServing)).toMatchObject({
      needs_quantity: true,
      reason: 'no_quantity',
      value: null,
    });
    expect(resolveQuantity({ amount: 2, unit: null }, noServing)).toMatchObject({
      needs_quantity: true,
      reason: 'no_serving',
    });
    expect(resolveQuantity({ amount: 2, unit: 'copo' }, food())).toMatchObject({
      needs_quantity: true,
      reason: 'unit_not_applicable',
    });
    expect(resolveQuantity({ amount: 2, unit: 'fatia' }, noServing)).toMatchObject({
      needs_quantity: true,
    });
    expect(resolveQuantity({ amount: 0, unit: 'g' }, food())).toMatchObject({
      needs_quantity: true,
      reason: 'invalid_amount',
    });
  });

  it('still honours grams when the food has no serving information', () => {
    const noServing = food({ serving_label: null, serving_size: null });
    expect(resolveQuantity({ amount: 150, unit: 'g' }, noServing)).toMatchObject({
      value: 150,
      source: 'metric',
    });
  });
});
