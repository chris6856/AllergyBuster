import {kvGetJson, kvPut} from './cache';

/**
 * POST /explain (2.0 M10, grounded explanations)
 *
 * Body: {title, detail, source?, sourceDate?}: one Product Insights finding,
 * which the app built from an official record (EU CosIng annex, Prop 65,
 * additive data...). Nothing about the user is sent.
 *
 * Claude rewrites ONLY those facts in plain language. A grounding check
 * rejects any reply containing a number that isn't in the input (a cheap
 * guard against invented limits, years or percentages); then the app keeps
 * showing the original text. Replies are cached per finding for 30 days.
 *
 * 200 {text}  |  200 {text: null} when no grounded explanation could be made
 */

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-5-5';
const CACHE_TTL = 30 * 24 * 3600;
const CACHE_VERSION = 'v1';
const MAX_FIELD = 1200;

export const EXPLAIN_SYSTEM = `You rewrite one finding from a product-information app in plain, friendly language for a shopper.

Rules:
- Use ONLY the facts in the finding. Do not add facts, numbers, dates, health effects, examples or regulations that are not stated.
- Do not say a product is safe or unsafe, and do not give medical or usage advice.
- Keep the meaning and the level of certainty exactly as given (for example "listed as" stays "listed as", not "causes").
- 2 or 3 short sentences. No preamble, headings, lists or quotes.
- If the finding is already plain, say it more simply in fewer words.`;

interface Env {
  ANTHROPIC_API_KEY: string;
  TIPS_CACHE: KVNamespace;
}

export interface ExplainInput {
  title: string;
  detail: string;
  source?: string;
  sourceDate?: string;
}

const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD);

export function parseExplainBody(body: unknown): ExplainInput | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const input = {title: clean(b.title), detail: clean(b.detail), source: clean(b.source), sourceDate: clean(b.sourceDate)};
  if (!input.title || !input.detail) {
    return null;
  }
  return input;
}

export function promptFor(i: ExplainInput): string {
  return [
    `Finding: ${i.title}`,
    `Details: ${i.detail}`,
    i.source ? `Source: ${i.source}${i.sourceDate ? ` (${i.sourceDate})` : ''}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Every number in the reply must appear in the input ("1,4-dioxane", "0.1%"...). */
export function isGrounded(reply: string, input: ExplainInput): boolean {
  const source = promptFor(input).replace(/,(?=\d{3}\b)/g, '');
  const nums = reply.replace(/,(?=\d{3}\b)/g, '').match(/\d+(?:\.\d+)?/g) ?? [];
  return nums.every(n => source.includes(n));
}

async function cacheKey(i: ExplainInput): Promise<string> {
  const data = new TextEncoder().encode(promptFor(i));
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hex = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `explain:${CACHE_VERSION}:${hex}`;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*'},
  });

export async function handleExplain(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({error: 'Invalid JSON body'}, 400);
  }
  const input = parseExplainBody(body);
  if (!input) {
    return json({error: 'title and detail are required'}, 400);
  }

  const key = await cacheKey(input);
  const cached = await kvGetJson<{text: string | null}>(env.TIPS_CACHE, key);
  if (cached) {
    return json(cached);
  }

  const response = await fetch(ANTHROPIC_API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 220,
      system: EXPLAIN_SYSTEM,
      messages: [{role: 'user', content: promptFor(input)}],
    }),
  });
  if (!response.ok) {
    return json({error: 'AI service error'}, 502); // not cached: retry later
  }
  const data = (await response.json()) as {content?: Array<{type: string; text?: string}>};
  const reply = data.content?.find(c => c.type === 'text')?.text?.trim() ?? '';
  const result = {text: reply && isGrounded(reply, input) ? reply : null};
  await kvPut(env.TIPS_CACHE, key, JSON.stringify(result), CACHE_TTL);
  return json(result);
}
