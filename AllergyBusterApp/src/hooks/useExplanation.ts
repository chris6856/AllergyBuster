import {useQuery} from '@tanstack/react-query';
import {Finding} from '../analysis/types';
import {fetchExplanation} from '../services/explainService';

/** Fetched only when the user taps "Explain in plain words"; kept for the session. */
export function useExplanation(f: Finding, enabled: boolean) {
  return useQuery({
    queryKey: ['explain', f.title, f.detail, f.source?.name],
    queryFn: () => fetchExplanation(f),
    enabled,
    staleTime: Infinity,
    retry: 1,
  });
}
