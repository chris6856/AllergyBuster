import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {getPurchaseHistory, openItemKeys} from '../storage/listStore';
import {AdvisorSettings, DEFAULT_ADVISOR, getAdvisorSettings, getSnoozes, setAdvisorSettings, setSnooze} from '../storage/advisorStore';
import {RestockSuggestion, restockSuggestions, snoozeRecord} from '../utils/advisor';

// Lives under 'lists' so any list change (add item, finish trip) refreshes it.
const KEY = ['lists', 'advisor'] as const;

export function useAdvisorSettings() {
  return useQuery({queryKey: [...KEY, 'settings'], queryFn: getAdvisorSettings, placeholderData: DEFAULT_ADVISOR});
}

/** Restock suggestions (on device), empty when the advisor is turned off. */
export function useRestockSuggestions() {
  return useQuery({
    queryKey: [...KEY, 'suggestions'],
    queryFn: async (): Promise<RestockSuggestion[]> => {
      const settings = await getAdvisorSettings();
      if (!settings.enabled) {
        return [];
      }
      const [history, onList, snoozes] = await Promise.all([getPurchaseHistory(), openItemKeys(), getSnoozes()]);
      return restockSuggestions(history, onList, snoozes, new Date());
    },
  });
}

export function useAdvisorActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({queryKey: KEY});
  return {
    notNow: useMutation({
      mutationFn: async (s: RestockSuggestion) => {
        const prev = (await getSnoozes())[s.itemKey];
        await setSnooze(s.itemKey, snoozeRecord(prev, s, new Date()));
      },
      onSettled: refresh,
    }),
    save: useMutation({mutationFn: (s: AdvisorSettings) => setAdvisorSettings(s), onSettled: refresh}),
  };
}
