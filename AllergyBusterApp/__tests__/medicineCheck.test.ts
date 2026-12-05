import {httpClient} from '../src/services/http';
import {fetchLabelByBarcode, ndcCandidates, parseLabel} from '../src/services/drugLabel';
import {analyzeMedicines, checkMedicines, labelTextFromDrugFactsPhoto, labelTextFromDrugLabel} from '../src/analysis/medicines';
import {Medicine} from '../src/types/medicine';
import {assessForList} from '../src/utils/listScanCheck';
import {medicineCheckForScan} from '../src/services/medicineScan';
import {listMedicines as listMedicinesMock} from '../src/storage/medicineStore';

jest.mock('../src/services/http', () => ({httpClient: {get: jest.fn()}}));
jest.mock('../src/storage/medicineStore', () => ({listMedicines: jest.fn()}));
const mockGet = httpClient.get as jest.Mock;

// Trimmed from the live openFDA label for Robitussin DM (2026-12-02).
const ROBITUSSIN = {
  set_id: 'robitussin-set-id',
  effective_time: '20250115',
  active_ingredient: ['Active ingredients (in each 20 ml) Purposes Dextromethorphan HBr, USP 20 mg Cough suppressant Guaifenesin, USP 200 mg Expectorant'],
  do_not_use: [
    "Do not use if you are now taking a prescription monoamine oxidase inhibitor (MAOI) (certain drugs for depression, psychiatric, or emotional conditions, or Parkinson's disease), or for 2 weeks after stopping the MAOI drug. If you do not know if your prescription drug contains an MAOI, ask a doctor or pharmacist before taking this product.",
  ],
  openfda: {
    brand_name: ['Robitussin Sugar-Free Dye-Free Cough Plus Chest Congestion DM'],
    substance_name: ['DEXTROMETHORPHAN HYDROBROMIDE', 'GUAIFENESIN'],
    package_ndc: ['0031-8760-12'],
    upc: ['0300318760129'],
  },
};

const med = (over: Partial<Medicine>): Medicine => ({
  id: over.displayName ?? 'm',
  enteredName: '',
  displayName: 'Medicine',
  rxcui: '1',
  ingredients: [],
  classes: [],
  addedAt: '2026-12-02T00:00:00.000Z',
  ...over,
});

const TRANYLCYPROMINE = med({displayName: 'tranylcypromine', ingredients: ['tranylcypromine'], classes: ['Monoamine Oxidase Inhibitor']});
const SOTALOL = med({displayName: 'sotalol', ingredients: ['sotalol'], classes: ['Antiarrhythmic']});
const DELSYM = med({displayName: 'Delsym', ingredients: ['dextromethorphan'], classes: []});
const WARFARIN = med({displayName: 'warfarin', ingredients: ['warfarin'], classes: ['Vitamin K Antagonist']});

describe('barcode → NDC', () => {
  it('derives the three NDC hyphenations from a UPC starting with 3', () => {
    expect(ndcCandidates('342126631011')).toEqual(['4212-6631-01', '42126-631-01', '42126-6310-1']);
    expect(ndcCandidates('0342126631011')).toContain('42126-6310-1');
  });
  it('returns nothing for non-drug barcodes', () => {
    expect(ndcCandidates('016000275263')).toEqual([]);
  });
});

describe('fetchLabelByBarcode', () => {
  beforeEach(() => mockGet.mockReset());

  it('accepts only a label whose own UPC/NDC matches the scan', async () => {
    const claritin = {set_id: 'x', openfda: {brand_name: ['Claritin'], upc: ['0000000000001'], package_ndc: ['1111-2222-33']}};
    mockGet.mockResolvedValue({data: {results: [claritin]}});
    expect(await fetchLabelByBarcode('300318760129')).toBeNull(); // loose search hit rejected

    mockGet.mockResolvedValue({data: {results: [claritin, ROBITUSSIN]}});
    const label = await fetchLabelByBarcode('300318760129');
    expect(label?.brandName).toMatch(/^Robitussin/);
    expect(label?.substances).toEqual(['dextromethorphan hydrobromide', 'guaifenesin']);
    expect(label?.url).toMatch(/dailymed.*setid=robitussin-set-id/);
    expect(label?.effectiveDate).toBe('2025-01-15');
  });

  it('treats openFDA 404 as no label', async () => {
    mockGet.mockRejectedValue({response: {status: 404}});
    expect(await fetchLabelByBarcode('300318760129')).toBeNull();
  });
});

describe('checkMedicines (Robitussin DM label)', () => {
  const label = labelTextFromDrugLabel(parseLabel(ROBITUSSIN));

  it('flags an MAOI the user takes, quoting the label', () => {
    const [f] = checkMedicines(label, [TRANYLCYPROMINE]);
    expect(f.level).toBe('alert');
    expect(f.title).toBe('Label warning relevant to tranylcypromine (MAOI)');
    expect(f.detail).toMatch(/^The label says: "Do not use if you are now taking a prescription monoamine oxidase inhibitor \(MAOI\)/);
    expect(f.source?.name).toMatch(/^FDA label: Robitussin/);
  });

  it('does not invent a warning for a medicine the label does not mention', () => {
    expect(checkMedicines(label, [SOTALOL])).toEqual([]);
  });

  it('flags the same active ingredient (possible double dose)', () => {
    expect(checkMedicines(label, [DELSYM])[0]).toMatchObject({level: 'alert', title: 'Same active ingredient as Delsym: dextromethorphan'});
  });

  it('skips medicines that were never recognised', () => {
    expect(checkMedicines(label, [med({displayName: 'solotal', rxcui: null, classes: ['Monoamine Oxidase Inhibitor']})])).toEqual([]);
  });
});

describe('analyzeMedicines', () => {
  const label = labelTextFromDrugLabel(parseLabel(ROBITUSSIN));
  it('is absent when the user has no medicines or there is no label', () => {
    expect(analyzeMedicines(label, [])).toBeNull();
    expect(analyzeMedicines(null, [SOTALOL])).toBeNull();
  });
  it('says "no warnings found" without implying it is safe, and always includes the disclaimer', () => {
    const s = analyzeMedicines(label, [SOTALOL])!;
    expect(s.status).toBe('reviewed_no_concern');
    expect(s.summary).toMatch(/isn't a guarantee: ask your pharmacist/);
    expect(s.findings.map(f => f.id)).toContain('med-disclaimer');
  });
  it('reports warnings as documented, and counts unrecognised medicines', () => {
    const s = analyzeMedicines(label, [TRANYLCYPROMINE, med({displayName: 'x', rxcui: null})])!;
    expect(s.status).toBe('documented');
    expect(s.level).toBe('alert');
    expect(s.findings.map(f => f.id)).toContain('med-unrecognised');
  });
});

describe('Drug Facts label photo', () => {
  const OCR = `Drug Facts
Active ingredients (in each 10 mL) Purpose
Dextromethorphan HBr 20 mg ...... Cough suppressant
Guaifenesin 400 mg ..... Expectorant
Uses temporarily relieves cough
Warnings
Do not use if you are now taking a prescription monoamine oxidase inhibitor (MAOI)
Ask a doctor before use if you have a persistent cough
Ask a doctor or pharmacist before use if you are taking a blood thinning (anticoagulant) drug
Keep out of reach of children`;

  it('reads active ingredients and warning passages', () => {
    const l = labelTextFromDrugFactsPhoto(OCR)!;
    expect(l.substances).toEqual(['dextromethorphan', 'guaifenesin']);
    expect(l.doNotUse).toMatch(/^Do not use if you are now taking a prescription monoamine oxidase inhibitor/);
    expect(l.askFirst).toMatch(/blood thinning \(anticoagulant\)/);
  });

  it('flags a blood thinner as a caution and a duplicate ingredient as an alert', () => {
    const f = checkMedicines(labelTextFromDrugFactsPhoto(OCR)!, [WARFARIN, DELSYM]);
    expect(f.map(x => [x.level, x.title])).toEqual([
      ['alert', 'Same active ingredient as Delsym: dextromethorphan'],
      ['caution', 'Label warning relevant to warfarin (blood thinner (anticoagulant))'],
    ]);
  });

  it('ignores photos that are not Drug Facts panels', () => {
    expect(labelTextFromDrugFactsPhoto('Ingredients: water, sugar')).toBeNull();
  });
});

describe('scan-to-list Medicine Check', () => {
  const record: any = {
    gtin: '0300318760129',
    allergens: {declared: [], traces: []},
    ingredientsText: '',
    additives: [],
    category: 'personal_care',
    completeness: {hasIngredients: true, hasAllergenTags: true},
  };
  const label = labelTextFromDrugLabel(parseLabel(ROBITUSSIN));

  it('warns before adding a product whose label warns about the user\'s medicine, with the disclaimer', () => {
    const a = assessForList(record, [], null, {medicineFindings: checkMedicines(label, [TRANYLCYPROMINE])});
    expect(a.verdict).toBe('warn');
    expect(a.reasons).toEqual(['Label warning relevant to tranylcypromine (MAOI)']);
    expect(a.disclaimer).toMatch(/Ask your pharmacist/);
  });

  it('adds without a disclaimer when the label has nothing about the user\'s medicines', () => {
    expect(assessForList(record, [], null, {medicineFindings: checkMedicines(label, [SOTALOL])})).toEqual({verdict: 'add', reasons: []});
  });

  it('never presents a drug as checked when its label could not be found', () => {
    const a = assessForList(record, [], null, {medicineLabelMissing: true});
    expect(a.verdict).toBe('add_with_note');
    expect(a.reasons[0]).toMatch(/Couldn't find its FDA label/);
    expect(a.disclaimer).toBeDefined();
  });
});

describe('medicineCheckForScan', () => {
  const listMedicines = listMedicinesMock as jest.Mock;

  beforeEach(() => mockGet.mockReset());

  it('sends nothing for non-drug barcodes or users without medicines', async () => {
    listMedicines.mockResolvedValue([TRANYLCYPROMINE]);
    expect(await medicineCheckForScan('0016000275263')).toEqual({});
    listMedicines.mockResolvedValue([]);
    expect(await medicineCheckForScan('0300318760129')).toEqual({});
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('checks the FDA label for drug barcodes, and reports a missing label', async () => {
    listMedicines.mockResolvedValue([TRANYLCYPROMINE]);
    mockGet.mockResolvedValue({data: {results: [ROBITUSSIN]}});
    const r = await medicineCheckForScan('0300318760129');
    expect(r.medicineFindings?.[0].title).toBe('Label warning relevant to tranylcypromine (MAOI)');

    mockGet.mockRejectedValue(new Error('offline'));
    expect(await medicineCheckForScan('0300318760129')).toEqual({medicineLabelMissing: true});
  });
});

describe('blood thinner + NSAID (warning only in the Warnings section)', () => {
  // Real openFDA label text for Advil Dual Action (2026-12-05): the
  // anticoagulant warning is only in "warnings", not in do_not_use/ask_doctor.
  const ADVIL = {
    set_id: 'advil-set-id',
    effective_time: '20250601',
    do_not_use: ['Do not use if you have ever had an allergic reaction to any other pain reliever/fever reducer right before or after heart surgery'],
    ask_doctor_or_pharmacist: ['Ask a doctor or pharmacist before use if you are taking any other drug containing an NSAID (prescription or nonprescription)'],
    warnings: [
      'Warnings NSAID stomach bleeding warning: This product contains an NSAID, which may cause severe stomach bleeding. The chance is higher if you: are age 60 or older have had stomach ulcers or bleeding problems take a blood thinning (anticoagulant) or steroid drug take other drugs containing prescription or nonprescription NSAIDs [aspirin, ibuprofen, naproxen, or others] have 3 or more alcoholic drinks every day while using this product.',
    ],
    openfda: {brand_name: ['Advil Dual Action with Acetaminophen'], substance_name: ['IBUPROFEN', 'ACETAMINOPHEN']},
  };
  const ELIQUIS = med({displayName: 'Eliquis', ingredients: ['apixaban'], classes: ['Factor Xa Inhibitor']});

  it('flags Eliquis as a caution, quoting the stomach bleeding warning', () => {
    const findings = checkMedicines(labelTextFromDrugLabel(parseLabel(ADVIL)), [ELIQUIS]);
    expect(findings.map(f => [f.level, f.title])).toEqual([['caution', 'Label warning relevant to Eliquis (blood thinner (anticoagulant))']]);
    expect(findings[0].detail).toMatch(/^The label says: "The chance is higher if you: .*take a blood thinning \(anticoagulant\)/);
  });

  it('is not "no warnings found" for Eliquis anymore', () => {
    const s = analyzeMedicines(labelTextFromDrugLabel(parseLabel(ADVIL)), [ELIQUIS])!;
    expect([s.level, s.status]).toEqual(['caution', 'documented']);
  });

  it('also reads the Warnings part of a photographed Drug Facts panel', () => {
    const ocr = `Drug Facts
Active ingredient (in each tablet) Purpose
Ibuprofen 200 mg ...... Pain reliever
Uses temporarily relieves minor aches and pains
Warnings
Stomach bleeding warning: This product contains an NSAID, which may cause severe stomach bleeding. The chance is higher if you take a blood thinning (anticoagulant) or steroid drug
Directions adults take 1 tablet every 4 to 6 hours`;
    const f = checkMedicines(labelTextFromDrugFactsPhoto(ocr)!, [ELIQUIS]);
    expect(f.map(x => x.level)).toEqual(['caution']);
  });
});
