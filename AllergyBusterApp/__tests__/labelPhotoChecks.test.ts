import {analyzeGmo} from '../src/analysis/gmo';
import {analyzeLabGrown} from '../src/analysis/labGrown';
import {recordFromLabelPhoto} from '../src/utils/labelIngredients';

// OCR text shaped like real packages: the claim sits outside the ingredient list.
const ICE_CREAM = `VANILLA FROZEN DESSERT
INGREDIENTS: Water, sugar, coconut oil, whey protein, natural flavor.
CONTAINS: MILK.
Made with animal-free dairy protein created through precision fermentation.`;

const CHIPS = `Ingredients: Corn, vegetable oil, salt.
Contains: none
Contains a bioengineered food ingredient.`;

const BREAD = `Ingredients: Wheat flour, water, yeast, salt.
Made in a facility that also processes sesame.`;

describe('label photo without a barcode', () => {
  it('builds a food record with the ingredient list and the whole label', () => {
    const r = recordFromLabelPhoto(ICE_CREAM);
    expect(r.ingredientsText).toMatch(/^Water, sugar/);
    expect(r.ingredientsText).not.toMatch(/precision/);
    expect(r.labelText).toMatch(/precision fermentation/);
    expect(r.ingredientsSource).toBe('label_photo');
  });

  it('finds lab-made claims printed outside the ingredient list', () => {
    const s = analyzeLabGrown(recordFromLabelPhoto(ICE_CREAM));
    expect(s.level).toBe('caution');
    expect(s.findings.map(f => f.title)).toContain('Made by precision fermentation: animal-free dairy protein');
    expect(s.findings[0].source?.name).toBe('Your label photo');
  });

  it('finds a bioengineered disclosure printed below the ingredient list', () => {
    const s = analyzeGmo(recordFromLabelPhoto(CHIPS));
    expect(s.findings[0].id).toBe('gmo-disclosed');
  });

  it('finds nothing on an ordinary label', () => {
    expect(analyzeLabGrown(recordFromLabelPhoto(BREAD)).findings).toEqual([]);
  });
});
