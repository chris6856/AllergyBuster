import {analyzeLabGrown, labGrownIn} from '../src/analysis/labGrown';
import {analyzeProduct} from '../src/analysis';
import {DEFAULT_PREFERENCES} from '../src/types/preferences';
import {ProductRecord} from '../src/types/product';

const product = (over: Partial<ProductRecord>): ProductRecord =>
  ({
    id: '1',
    name: 'Test',
    brand: '',
    allergens: {declared: [], traces: []},
    ingredientsText: 'water, sugar',
    source: 'openfoodfacts',
    gtin: '0000000000017',
    category: 'food',
    categoryTags: [],
    additives: [],
    labels: [],
    ingredientsAnalysis: [],
    novaGroup: null,
    packaging: [],
    nutrition: null,
    completeness: {hasIngredients: true, hasAllergenTags: false, hasNutrition: false, hasPackaging: false, sourceScore: null},
    sourceUpdatedAt: null,
    fetchedAt: '2026-12-24T00:00:00.000Z',
    ...over,
  }) as ProductRecord;

const m = (name: string, ingredientsText: string, brand = '') => labGrownIn({name, brand, ingredientsText});

describe('labGrownIn', () => {
  it('finds cell-cultivated meat and seafood wording', () => {
    expect(m('Cultivated Chicken Breast', 'cell-cultivated chicken, salt').cell).toBe(true);
    expect(m('Salmon saku', 'cell-cultured coho salmon').cell).toBe(true);
    expect(m('Bacon strips', 'plant protein, cultivated pork fat').cell).toBe(true);
    expect(m('Nuggets', 'lab-grown chicken, breading').cell).toBe(true);
  });

  it('ignores ordinary cultured and cultivated foods', () => {
    for (const text of [
      'cultured pasteurized milk, salt',
      'cultured cream, butter',
      'chicken, water, cultured celery powder, sea salt',
      'cultivated mushrooms, cultured dextrose',
      'beef, cultured sugar, vinegar',
    ]) {
      const r = m('Food', text);
      expect([text, r.cell, r.fermented.length]).toEqual([text, false, 0]);
    }
  });

  it('finds precision-fermented proteins and marks milk and egg ones', () => {
    const ice = m('Vanilla frozen dessert', 'water, sugar, non-animal whey protein (beta-lactoglobulin), coconut oil');
    expect(ice.fermented).toEqual([{what: 'animal-free dairy protein', milk: true, egg: false}]);
    expect(m('Milk', 'water, animal-free dairy protein, sunflower oil').fermented[0].milk).toBe(true);
    expect(m('Egg white', 'animal-free egg white protein').fermented[0].egg).toBe(true);
    expect(m('Burger', 'water, soy protein concentrate, soy leghemoglobin').fermented[0].what).toMatch(/leghemoglobin/);
  });

  it('finds the other label words for lab-made food', () => {
    const cell = ['cultivated chicken', 'cultivated fish', 'cultivated meat', 'cell based meat', 'cell-based chicken', 'cell cultured salmon'];
    for (const t of cell) {
      expect([t, m('', t).cell]).toEqual([t, true]);
    }
    const fermented: [string, string][] = [
      ['animal free dairy', 'animal-free dairy protein'],
      ['animal free eggs', 'animal-free egg protein'],
      ['animal-free egg whites', 'animal-free egg protein'],
      ['precision-fermented whey', 'an ingredient made by precision fermentation'],
      ['water, yeast-derived protein', 'protein made by yeast'],
      ['protein from yeast, salt', 'protein made by yeast'],
      ['flora-based protein', 'a "flora-based" (microbe-made) ingredient'],
    ];
    for (const [t, what] of fermented) {
      expect([t, m('', t).fermented.map(f => f.what)]).toEqual([t, [what]]);
    }
    // Ordinary yeast ingredients are not lab-made protein.
    expect(m('', 'yeast extract, nutritional yeast, baker\'s yeast').fermented).toEqual([]);
  });

  it('gives each finding its own id', () => {
    const s = analyzeLabGrown(product({ingredientsText: 'animal-free whey protein, animal-free egg white'}));
    expect(new Set(s.findings.map(f => f.id)).size).toBe(s.findings.length);
  });

  it('finds mycoprotein and known brands', () => {
    expect(m('Meatless pieces', 'mycoprotein (52%), rehydrated free range egg white').mycoprotein).toBe(true);
    expect(m('Chocolate milk', 'water, sugar', 'Bored Cow').brand?.name).toBe('Bored Cow');
    expect(m('Whole milk', 'milk, vitamin D3', 'Horizon').brand).toBeNull();
  });
});

describe('analyzeLabGrown', () => {
  it('flags cell-cultivated meat as a caution with its labeling source', () => {
    const s = analyzeLabGrown(product({name: 'Cultivated chicken', ingredientsText: 'cell-cultivated chicken'}));
    expect(s.level).toBe('caution');
    expect(s.findings[0].title).toBe('Lab-grown (cell-cultivated) meat or seafood');
    expect(s.findings[0].source?.name).toMatch(/USDA/);
    const fish = analyzeLabGrown(product({name: 'Salmon', ingredientsText: 'cell-cultured salmon'}));
    expect(fish.findings[0].source?.name).toMatch(/FDA/);
  });

  it('explains that animal-free whey is still a milk allergen', () => {
    const s = analyzeLabGrown(product({ingredientsText: 'water, non-animal whey protein'}));
    expect(s.findings[0].detail).toMatch(/milk allergen/);
  });

  it('reports brand-only matches as information, and nothing found as ok', () => {
    expect(analyzeLabGrown(product({brand: 'Perfect Day', ingredientsText: 'whey protein'})).level).toBe('info');
    const none = analyzeLabGrown(product({ingredientsText: 'milk, vitamin D3'}));
    expect([none.level, none.summary]).toEqual(['ok', 'No lab-grown or precision-fermented ingredients found']);
  });

  it('shows on food only when the preference is on', () => {
    const p = product({ingredientsText: 'cell-cultivated chicken'});
    const ids = (on: boolean) => analyzeProduct(p, [], {...DEFAULT_PREFERENCES, labGrown: on}).sections.map(s => s.id);
    expect(ids(true)).toContain('labgrown');
    expect(ids(false)).not.toContain('labgrown');
  });
});
