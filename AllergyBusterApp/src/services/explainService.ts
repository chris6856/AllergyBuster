import {httpClient} from './http';
import {EXPLAIN_URL} from '../constants/config';
import {Finding} from '../analysis/types';

/**
 * Plain-language summary of one finding (2.0 M10). Only the finding's own
 * public text and source are sent; nothing about the user. Returns null
 * when the Worker couldn't produce a summary grounded in that text.
 */
export async function fetchExplanation(f: Finding): Promise<string | null> {
  const res = await httpClient.post(
    EXPLAIN_URL,
    {title: f.title, detail: f.detail ?? '', source: f.source?.name ?? '', sourceDate: f.source?.date?.slice(0, 10) ?? ''},
    {timeout: 20000},
  );
  const text = res.data?.text;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}
