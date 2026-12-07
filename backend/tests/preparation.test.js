import { describe, expect, it } from 'vitest';
import {
  deriveBaseAndPreparation,
  extractPreparation,
  normalizePreparation,
} from '../src/utils/preparation.js';

describe('normalizePreparation', () => {
  it.each([
    ['cozida', 'cozido'],
    ['Cozido', 'cozido'],
    ['CRUA', 'cru'],
    ['grelhada', 'grelhado'],
    ['fritas', 'frito'],
    ['assado', 'assado'],
    ['refogada', 'refogado'],
    ['empanado', 'à milanesa'],
    ['à milanesa', 'à milanesa'],
    ['a milanesa', 'à milanesa'],
  ])('%s -> %s', (input, expected) => expect(normalizePreparation(input)).toBe(expected));

  it.each([['batata'], [''], [null], ['defumado']])('%j is not a known preparation', (input) => {
    expect(normalizePreparation(input)).toBeNull();
  });
});

describe('extractPreparation', () => {
  it.each([
    ['frango frito', 'frango', 'frito'],
    ['frango grelhada', 'frango', 'grelhado'],
    ['batata cozida', 'batata', 'cozido'],
    ['banana crua', 'banana', 'cru'],
    ['bife a milanesa', 'bife', 'à milanesa'],
    ['peito de frango sem pele assado', 'peito de frango sem pele', 'assado'],
    ['arroz', 'arroz', null],
  ])('%s', (input, text, preparation) => {
    expect(extractPreparation(input)).toEqual({ text, preparation });
  });

  it('leaves a text that is only a preparation word untouched', () => {
    expect(extractPreparation('frito')).toEqual({ text: 'frito', preparation: null });
  });
});

describe('deriveBaseAndPreparation (TACO names)', () => {
  it.each([
    ['Frango, peito, sem pele, grelhado', 'Frango, peito, sem pele', 'grelhado'],
    ['Arroz, tipo 1, cozido', 'Arroz, tipo 1', 'cozido'],
    ['Arroz, tipo 1, cru', 'Arroz, tipo 1', 'cru'],
    ['Abóbora, moranga, refogada', 'Abóbora, moranga', 'refogado'],
    ['Batata, inglesa, frita', 'Batata, inglesa', 'frito'],
    ['Carne, bovina, costela, assada', 'Carne, bovina, costela', 'assado'],
    ['Ovo, de galinha, inteiro, cozido/10minutos', 'Ovo, de galinha, inteiro', 'cozido'],
    ['Carne, bovina, contra-filé, à milanesa', 'Carne, bovina, contra-filé', 'à milanesa'],
  ])('%s', (name, base, preparation) => {
    expect(deriveBaseAndPreparation(name)).toEqual({ base, preparation });
  });

  it('keeps the whole name as the base when there is no preparation', () => {
    expect(deriveBaseAndPreparation('Azeite, de oliva, extra virgem')).toEqual({
      base: 'Azeite, de oliva, extra virgem',
      preparation: null,
    });
    expect(deriveBaseAndPreparation('Mortadela')).toEqual({ base: 'Mortadela', preparation: null });
  });
});
