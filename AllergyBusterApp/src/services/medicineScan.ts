import {checkMedicines, labelTextFromDrugLabel} from '../analysis/medicines';
import {listMedicines} from '../storage/medicineStore';
import {fetchLabelByBarcode, ndcCandidates} from './drugLabel';
import {ListScanExtras} from '../utils/listScanCheck';

/**
 * Medicine Check for scan-to-list (2.0 M19): only for drug barcodes (UPC
 * starting with 3, which carries the NDC) and only if the user has added
 * medicines; otherwise nothing is sent to openFDA. Never throws: a failed
 * label lookup is reported as "label missing" so the item isn't presented
 * as checked.
 */
export async function medicineCheckForScan(gtin: string): Promise<Pick<ListScanExtras, 'medicineFindings' | 'medicineLabelMissing'>> {
  if (ndcCandidates(gtin).length === 0) {
    return {};
  }
  const meds = await listMedicines().catch(() => []);
  if (meds.length === 0) {
    return {};
  }
  try {
    const label = await fetchLabelByBarcode(gtin);
    if (!label) {
      return {medicineLabelMissing: true};
    }
    return {medicineFindings: checkMedicines(labelTextFromDrugLabel(label), meds)};
  } catch {
    return {medicineLabelMissing: true};
  }
}
