import {useQuery} from '@tanstack/react-query';
import {fetchLabelByBarcode} from '../services/drugLabel';

/** The FDA label for a barcode, fetched only when the user has medicines. */
export function useDrugLabel(gtin: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['drugLabel', gtin],
    queryFn: () => fetchLabelByBarcode(gtin!),
    enabled: enabled && !!gtin,
    staleTime: 1000 * 60 * 60 * 24,
    retry: 1,
  });
}
