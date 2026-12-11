import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {addStore, listStores, removeStore} from '../storage/storeStore';
import {setListStore} from '../storage/listStore';
import {fetchStoreInfo, KrogerLocation, storeAddress, storeDisplayName} from '../services/krogerStores';
import {Fulfilment, Store} from '../types/pantry';

const KEY = ['lists', 'stores'] as const;

export function useStores() {
  return useQuery({queryKey: KEY, queryFn: listStores});
}

export function useStoreActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({queryKey: ['lists']});
  return {
    save: useMutation({
      mutationFn: (l: KrogerLocation) =>
        addStore({retailer: 'kroger', locationId: l.locationId, name: storeDisplayName(l), address: storeAddress(l)}),
      onSettled: refresh,
    }),
    remove: useMutation({mutationFn: (id: string) => removeStore(id), onSettled: refresh}),
    setForList: useMutation({
      mutationFn: ([listId, storeId, fulfilment]: [string, string | null, Fulfilment]) => setListStore(listId, storeId, fulfilment),
      onSettled: refresh,
    }),
  };
}

/** Price, sale, aisle and stock at the list's store for its products (cached 1 hour). */
export function useStoreInfo(store: Store | null | undefined, gtins: string[]) {
  const sorted = [...new Set(gtins)].sort();
  return useQuery({
    queryKey: ['storeInfo', store?.locationId, sorted],
    queryFn: () => fetchStoreInfo(store!.locationId, sorted),
    enabled: !!store && sorted.length > 0,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}
