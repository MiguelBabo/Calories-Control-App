import { describe, expect, it } from 'vitest';
import { createFoodDictionary } from '../src/services/foodDictionary.js';
import { segmentMeal, splitKnownCombination } from '../src/services/mealSegmenter.js';

// A tiny catalogue: [name, ...aliases], all already normalized.
const CATALOGUE = [
  ['arroz branco cozido', 'arroz'],
  ['feijao carioca cozido', 'feijao'],
  ['peito de frango grelhado', 'frango', 'frango grelhado'],
  ['frango peito com pele assado'],
  ['bife', 'contra file grelhado'],
  ['ovo de galinha cozido', 'ovo'],
  ['banana prata', 'banana'],
  ['pao frances', 'pao'],
  ['pao de queijo'],
  ['manteiga com sal', 'manteiga'],
  ['cafe coado', 'cafe'],
  ['leite integral', 'leite'],
  ['batata inglesa cozida', 'batata'],
  ['pizza de mussarela', 'pizza'],
];

const dictionary = createFoodDictionary({
  foodRepository: {
    listSearchDocs: async () =>
      CATALOGUE.map(([name, ...aliases]) => ({ name_normalized: name, aliases })),
  },
});
await dictionary.ensureLoaded();
const split = (text) => segmentMeal(text, (t) => dictionary.isKnown(t));

describe('different ways of typing the same two foods', () => {
  it.each([
    'arroz com frango',
    'arroz, frango',
    'arroz. frango',
    'arroz.frango',
    'arroz e frango',
    'arroz + frango',
    'arroz/frango',
    'arroz; frango',
    'arroz\nfrango',
    'arroz - frango',
    'ARROZ COM FRANGO',
    'Arroz,Frango',
    'arroz c/ frango',
    'arroz junto com frango',
    'arroz mais frango',
    '  arroz   com   frango  ',
  ])('%j -> arroz | frango', (text) => {
    expect(split(text)).toEqual(['arroz', 'frango']);
  });
});

describe('several foods', () => {
  it('splits lists with mixed separators', () => {
    expect(split('arroz, feijão e bife')).toEqual(['arroz', 'feijao', 'bife']);
    expect(split('arroz com feijão e bife com batata')).toEqual([
      'arroz',
      'feijao',
      'bife',
      'batata',
    ]);
    expect(split('pão com manteiga e café com leite')).toEqual([
      'pao',
      'manteiga',
      'cafe',
      'leite',
    ]);
    expect(split('pão de queijo e café')).toEqual(['pao de queijo', 'cafe']);
  });

  it('keeps a food whose name contains "com" or "e" in one piece', () => {
    expect(split('manteiga com sal')).toEqual(['manteiga com sal']);
    expect(split('frango com pele')).toEqual(['frango com pele']);
    expect(split('arroz e manteiga com sal')).toEqual(['arroz', 'manteiga com sal']);
  });

  it('keeps quantities attached to their food', () => {
    expect(split('2 ovos e 1 banana')).toEqual(['2 ovo'.replace('ovo', 'ovos'), '1 banana']);
    expect(split('200g de arroz com 100g de frango')).toEqual(['200g de arroz', '100g de frango']);
    expect(split('duas fatias de pizza e um copo de leite')).toEqual([
      '2 fatias de pizza',
      '1 copo de leite',
    ]);
    expect(split('arroz 200g, frango 150g')).toEqual(['arroz 200g', 'frango 150g']);
  });

  it('does not treat decimals as separators', () => {
    expect(split('0,5 kg de arroz')).toEqual(['0.5 kg de arroz']);
    expect(split('1 e meia banana')).toEqual(['1.5 banana']);
    expect(split('meia banana e meio pão')).toEqual(['0.5 banana', '0.5 pao']);
    expect(split('1/2 banana')).toEqual(['0.5 banana']);
  });
});

describe('edge cases', () => {
  it('ignores separators at the edges and empty input', () => {
    expect(split('com arroz')).toEqual(['arroz']);
    expect(split('arroz e')).toEqual(['arroz']);
    expect(split('arroz,,, frango')).toEqual(['arroz', 'frango']);
    expect(split('')).toEqual([]);
    expect(split('  ,  ; ')).toEqual([]);
  });

  it('a single unknown dish with no separator stays one piece', () => {
    expect(split('torta de limão')).toEqual(['torta de limao']);
  });

  it('when nothing is recognised the phrase stays whole: the AI decides one dish or several', () => {
    expect(split('xyz com abc')).toEqual(['xyz com abc']);
    expect(split('romeu e julieta')).toEqual(['romeu e julieta']);
    // but as soon as one part is a known food, the rest is cut off from it
    expect(split('romeu e julieta com arroz')).toEqual(['romeu e julieta', 'arroz']);
  });

  it('recognises one known food next to an unknown one', () => {
    expect(split('arroz com pirão')).toEqual(['arroz', 'pirao']);
  });

  it('survives absurd input without hanging', () => {
    const many = Array.from({ length: 40 }, () => 'arroz com').join(' ');
    const started = Date.now();
    expect(split(many).length).toBeGreaterThan(20);
    expect(Date.now() - started).toBeLessThan(1500);
  });
});

describe('splitKnownCombination (guard against AI "dishes" that are combinations)', () => {
  const combo = (name) => splitKnownCombination(name, (t) => dictionary.isKnown(t));

  it('detects a combination of known foods', () => {
    expect(combo('Arroz com frango')).toEqual(['arroz', 'frango']);
    expect(combo('Feijão e arroz')).toEqual(['feijao', 'arroz']);
  });

  it('does not flag a single food, even with "com" in its name', () => {
    expect(combo('Manteiga com sal')).toBeNull();
    expect(combo('Pizza de mussarela')).toBeNull();
  });

  it('does not flag a combination when a part is unknown (it may be one dish)', () => {
    expect(combo('Pizza com borda recheada')).toBeNull();
  });

  it('ignores the text inside parentheses', () => {
    expect(combo('Hot-dog completo (pão, salsicha e molho)')).toBeNull();
    expect(combo('Prato feito (arroz, feijão e bife)')).toBeNull();
  });
});
