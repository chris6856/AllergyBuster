/**
 * YourHealthIQ (formerly AllergyBuster) Worker
 *
 * Endpoints:
 *
 *   GET  /tip?date=YYYY-MM-DD
 *     Returns { text, date } — AI-generated allergy tip, cached 25h in KV.
 *
 *   GET  /chains?query=mcdonalds
 *     Returns matching chain restaurant records with full allergen data.
 *
 *   GET  /chains/:id
 *     Returns a single chain record by ID.
 *
 *   PUT  /chains/:id          (requires Authorization: Bearer ADMIN_KEY)
 *     Creates or updates a chain record. Body is JSON matching ChainRecord.
 *
 *   DELETE /chains/:id        (requires Authorization: Bearer ADMIN_KEY)
 *     Removes a chain record and updates the search index.
 *
 * Required bindings (wrangler.toml):
 *   TIPS_CACHE  — KV namespace for tip cache
 *   CHAINS_DB   — KV namespace for chain allergen database
 *
 *   GET  /lookup?barcode=…[&locationId=…]        — see lookup.ts
 *   GET  /kroger/locations, /kroger/products   — see kroger.ts
 *   GET  /instacart/status, POST /instacart/list — see instacart.ts
 *
 * Required secrets (wrangler secret put):
 *   ANTHROPIC_API_KEY
 *   ADMIN_KEY
 *   KROGER_CLIENT_ID, KROGER_CLIENT_SECRET
 */

import {handleKroger} from './kroger';
import {handleKrogerAccount} from './krogerAccount';
import {handleLookup} from './lookup';
import {handleExplain} from './explain';
import {handleInstacart} from './instacart';

export interface Env {
  TIPS_CACHE: KVNamespace;
  CHAINS_DB: KVNamespace;
  ESTABLISHMENTS_DB: D1Database;
  ANTHROPIC_API_KEY: string;
  ADMIN_KEY: string;
  SENDGRID_API_KEY: string;
  GOOGLE_PLACES_API_KEY: string;
  KROGER_CLIENT_ID: string;
  KROGER_CLIENT_SECRET: string;
  KROGER_API_BASE?: string;
  KROGER_REDIRECT_URI?: string;
  EDAMAM_APP_ID?: string;
  EDAMAM_APP_KEY?: string;
  INSTACART_API_KEY?: string;
  INSTACART_API_BASE?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface ContributionRecord {
  id: string;
  submittedAt: string;        // ISO timestamp
  status: 'pending';
  restaurant: string;
  location: string;
  menuItem: string;
  allergens: string[];
  notes: string;
}

interface ChainMenuItemAllergens {
  declared: string[];
  mayContain: string[];
  dataAvailable: boolean;
}

interface ChainMenuItem {
  name: string;
  description?: string;
  allergens: ChainMenuItemAllergens;
}

interface ChainRecord {
  id: string;
  name: string;
  aliases: string[];      // lowercase search terms
  cuisineType: string;
  sourceUrl: string;      // restaurant's published allergen guide
  lastUpdated: string;    // YYYY-MM-DD
  menuItems: ChainMenuItem[];
}

// Index entry — lightweight, stored separately to avoid fetching all chains on search
interface ChainIndexEntry {
  id: string;
  name: string;
  aliases: string[];
}

const INDEX_KEY = 'index:chains';

// Short in-app privacy summary. The full policy is YourHealthIQWeb/privacy.html
// (https://yourhealthiq.health/privacy.html); keep the two in sync.
const PRIVACY_POLICY_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>YourHealthIQ Privacy Policy</title>
<style>body{font-family:sans-serif;max-width:700px;margin:40px auto;padding:0 20px;line-height:1.6;color:#333}h1{color:#2E7D32}h2{margin-top:2em}</style>
</head><body>
<h1>YourHealthIQ Privacy Policy</h1>
<p><em>Last updated: December 6, 2026</em></p>
<p>YourHealthIQ (formerly AllergyBuster) does not require an account, does not sell your data, and does not link your scans, searches, location or questions to you. The full policy is at <a href="https://yourhealthiq.health/privacy.html">yourhealthiq.health/privacy.html</a>.</p>
<h2>Stored only on your phone</h2>
<p>Your allergy profile, preferences, medicines, saved products and your decisions about them, shopping lists, purchase history, saved stores, loyalty number, free-scan count and settings stay on your phone and are not sent to us. They are deleted when you uninstall the app.</p>
<h2>How the app looks things up</h2>
<ul>
<li><strong>Barcode scans:</strong> the barcode is sent to our server (Cloudflare Workers), which looks it up in Open Food Facts, Open Beauty Facts, Open Products Facts and Edamam, and if none knows it, Kroger's product catalog. The barcode and public product information are cached for up to 24 hours (6 hours if not found), not linked to you.</li>
<li><strong>Label photos:</strong> read on your phone with on-device text recognition (Google ML Kit). Photos are not uploaded or saved to your photo library.</li>
<li><strong>Saved product checks:</strong> about once a week, your saved products' barcodes are looked up again the same way, to spot ingredient changes.</li>
<li><strong>Recall alerts:</strong> the app downloads the FDA's public recall list (openFDA) and checks your shopping lists on your phone. Nothing about your lists is sent.</li>
<li><strong>My Medicines:</strong> medicine names you type are sent directly to the U.S. National Library of Medicine (RxNav) to recognize them. When you have medicines saved and scan a medicine barcode, the barcode is sent directly to openFDA for the product's label, which is checked on your phone. Your medicine list never leaves your phone. Medicine Check is not medical advice.</li>
<li><strong>Stores and prices:</strong> ZIP codes you search, and a list's store ID and product barcodes, are sent through our server to Kroger for nearby stores, prices, sales, aisles and stock, without anything that identifies you. Your loyalty number stays on your phone.</li>
<li><strong>Kroger account (optional):</strong> you sign in on Kroger's website; we never see your password. Our server keeps Kroger's cart access encrypted, linked only to a random key on your phone, until you disconnect (or 180 days unused).</li>
<li><strong>Instacart (optional):</strong> if you shop a list with Instacart, the names, quantities and barcodes of the items you choose are sent through our server to Instacart to build a shopping page, without anything that identifies you. Shopping and checkout happen on Instacart under its own privacy policy.</li>
<li><strong>Simpler alternatives:</strong> the product's category is sent to Open Food Facts' search to find similar products. Nothing about you is sent.</li>
<li><strong>Product searches:</strong> sent directly to Open Food Facts, and to Edamam if needed.</li>
<li><strong>Restaurant searches:</strong> your search text and, if you use "near me", your location are sent through our server to the Google Places API. Results are cached for up to 1 hour with the location rounded to roughly 100 meters, without anything that identifies you.</li>
<li><strong>The assistant:</strong> your questions and recent conversation messages are sent through our server to Anthropic's Claude API to generate replies. We do not store conversations.</li>
<li><strong>Plain-language explanations:</strong> when you tap "Explain in plain words", the finding's text and source are sent through our server to Anthropic's Claude API. Nothing about you is sent; the rewritten text is cached for up to 30 days.</li>
<li><strong>Daily tips:</strong> generated by Anthropic's Claude API. No information about you is sent.</li>
</ul>
<h2>Website forms</h2>
<p>If you contact us through yourhealthiq.health, we receive the name, email address and message you send, solely to respond to you.</p>
<h2>Purchases</h2>
<p>Subscriptions and purchases are handled by Apple or Google. We do not receive payment information.</p>
<h2>Children</h2>
<p>YourHealthIQ is not directed at children under 13 and does not knowingly collect data from children.</p>
<h2>Contact</h2>
<p>Questions? Email <a href="mailto:info@yourhealthiq.health">info@yourhealthiq.health</a>.</p>
</body></html>`;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {status, headers: CORS_HEADERS});
}

function unauthorized(): Response {
  return json({error: 'Unauthorized'}, 401);
}

function isAdmin(request: Request, env: Env): boolean {
  const auth = request.headers.get('Authorization') ?? '';
  return env.ADMIN_KEY ? auth === `Bearer ${env.ADMIN_KEY}` : false;
}

async function getIndex(env: Env): Promise<ChainIndexEntry[]> {
  const raw = await env.CHAINS_DB.get(INDEX_KEY);
  return raw ? (JSON.parse(raw) as ChainIndexEntry[]) : [];
}

async function saveIndex(env: Env, index: ChainIndexEntry[]): Promise<void> {
  await env.CHAINS_DB.put(INDEX_KEY, JSON.stringify(index));
}

// ─── Tips handler ─────────────────────────────────────────────────────────────

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-4-5-20251001';

const TIP_CATEGORIES = [
  'hidden allergen sources in unexpected foods (e.g. sauces, medications, stamps)',
  'dining out at restaurants safely — what to ask and who to ask',
  'cross-contact prevention in shared kitchens at home',
  'how to read allergen labels — "may contain", advisory warnings, precautionary statements',
  'travelling with food allergies — planes, hotels, foreign countries',
  'grocery shopping strategies — store brands, seasonal items, reformulated products',
  'emergency preparedness — epinephrine, action plans, wearing medical ID',
  'social situations — parties, potlucks, school events, work lunches',
  'cooking and baking allergen-free substitutions at home',
  'seasonal allergy risks — holiday foods, Halloween candy, Easter chocolate',
  'cosmetics, skincare and non-food allergen sources',
  'understanding the difference between allergy, intolerance and sensitivity',
  'children with food allergies — school, sleepovers, sports',
  'how to talk to restaurant staff and chefs effectively',
];

async function generateTip(apiKey: string, date: string): Promise<string> {
  const seed = parseInt(date.replace(/-/g, '').slice(-4), 10);
  const category = TIP_CATEGORIES[seed % TIP_CATEGORIES.length];

  const prompt = `Today is ${date}. Write one specific, practical tip for people managing food allergies. Focus ONLY on this topic: ${category}.

Rules:
- 1–3 sentences
- Concrete and actionable — name specific foods, situations, or steps
- Do NOT give generic label-reading advice unless the topic is specifically about labels
- Plain, friendly language for a mobile app
- Must be clearly different from yesterday's tip

Respond with ONLY the tip text — no preamble, no quotes, no bullet points.`;

  const response = await fetch(ANTHROPIC_API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 200,
      messages: [{role: 'user', content: prompt}],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Anthropic API error: ${response.status} — ${body}`);
  }

  const data = (await response.json()) as {
    content: Array<{type: string; text: string}>;
  };

  const text = data.content.find(c => c.type === 'text')?.text?.trim();
  if (!text) {throw new Error('No text content in Anthropic response');}
  return text;
}

async function handleTip(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const date = url.searchParams.get('date') ?? new Date().toISOString().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return json({error: 'Invalid date format'}, 400);
  }

  const cacheKey = `tip:${date}`;
  const cached = await env.TIPS_CACHE.get(cacheKey);
  if (cached) {return new Response(cached, {headers: CORS_HEADERS});}

  let tipText: string;
  try {
    tipText = await generateTip(env.ANTHROPIC_API_KEY, date);
  } catch (err) {
    return json({error: 'Failed to generate tip', detail: String(err)}, 502);
  }

  const payload = JSON.stringify({text: tipText, date});
  await env.TIPS_CACHE.put(cacheKey, payload, {expirationTtl: 90_000});
  return new Response(payload, {headers: CORS_HEADERS});
}

// ─── Contact handler ──────────────────────────────────────────────────────────

async function handlePostContact(request: Request, env: Env): Promise<Response> {
  let body: { firstName?: string; lastName?: string; email?: string; topic?: string; message?: string; site?: string };
  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const { firstName, email, topic, message } = body;
  if (!firstName?.trim() || !email?.trim() || !topic?.trim() || !message?.trim()) {
    return json({ error: 'firstName, email, topic, and message are required' }, 400);
  }

  const fullName = `${firstName.trim()} ${(body.lastName ?? '').trim()}`.trim();
  const subjectMap: Record<string, string> = {
    'app-support':  'App Support / Bug Report',
    'data-error':   'Allergen Data Error',
    'feedback':     'General Feedback',
    'privacy':      'Privacy or Legal',
    'partnership':  'Partnership / Press',
    'other':        'Other',
    // YourHealthIQ website (Contact + Share an idea)
    'subscription':    'Subscription or purchase',
    'idea':            'Idea',
    'finding':         'Product finding',
    'data-correction': 'Product data correction',
    'store-request':   'Store request',
  };
  const topicLabel = subjectMap[topic] ?? topic.slice(0, 40);

  // The YourHealthIQ website (yourhealthiq.health) sends site: 'yourhealthiq';
  // its messages go to the YourHealthIQ mailbox. Everything else is AllergyBuster.
  const yhiq = body.site === 'yourhealthiq';
  const brand = yhiq ? 'YourHealthIQ' : 'AllergyBuster';
  const inbox = yhiq ? 'info@yourhealthiq.health' : 'info@allergybusted.com';
  // Visitor text goes into an HTML email: escape it.
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.SENDGRID_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      // Sender stays on the SendGrid-verified allergybusted.com domain until
      // yourhealthiq.health is authenticated in SendGrid.
      from: { email: 'noreply@allergybusted.com', name: `${brand} Contact` },
      reply_to: { email: email.trim(), name: fullName },
      personalizations: [{ to: [{ email: inbox }] }],
      subject: `[${brand}] ${topicLabel} — ${fullName}`,
      content: [
        { type: 'text/plain', value: `From: ${fullName} <${email.trim()}>\nTopic: ${topicLabel}\n\n${message.trim()}` },
        { type: 'text/html',  value: `<p><strong>From:</strong> ${esc(fullName)} &lt;${esc(email.trim())}&gt;</p><p><strong>Topic:</strong> ${esc(topicLabel)}</p><hr/><p style="white-space:pre-wrap">${esc(message.trim())}</p>` },
      ],
    }),
  });

  if (!res.ok) {
    const detail = await res.text();
    return json({ error: 'Failed to send email', detail }, 502);
  }

  return json({ success: true });
}

// ─── Contributions handler ────────────────────────────────────────────────────

async function handlePostContribution(request: Request, env: Env): Promise<Response> {
  let body: Partial<ContributionRecord>;
  try {
    body = await request.json() as Partial<ContributionRecord>;
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  if (!body.restaurant?.trim()) {
    return json({ error: 'restaurant is required' }, 400);
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const record: ContributionRecord = {
    id,
    submittedAt: new Date().toISOString(),
    status: 'pending',
    restaurant: body.restaurant.trim(),
    location: body.location?.trim() ?? '',
    menuItem: body.menuItem?.trim() ?? '',
    allergens: Array.isArray(body.allergens) ? body.allergens : [],
    notes: body.notes?.trim() ?? '',
  };

  await env.CHAINS_DB.put(`contribution:${id}`, JSON.stringify(record));
  return json({ success: true, id });
}

// ─── Admin: list & delete contributions ──────────────────────────────────────

async function handleGetContributions(request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return unauthorized();

  const listed = await env.CHAINS_DB.list({ prefix: 'contribution:' });
  const records = await Promise.all(
    listed.keys.map(async k => {
      const raw = await env.CHAINS_DB.get(k.name);
      return raw ? JSON.parse(raw) : null;
    })
  );

  return json(records.filter(Boolean));
}

async function handleDeleteContribution(id: string, request: Request, env: Env): Promise<Response> {
  if (!isAdmin(request, env)) return unauthorized();
  await env.CHAINS_DB.delete(`contribution:${id}`);
  return json({ success: true, id });
}

// ─── Chains handlers ──────────────────────────────────────────────────────────

async function handleGetChains(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const query = (url.searchParams.get('query') ?? '').toLowerCase().trim();

  const index = await getIndex(env);

  // Filter index by query
  const matches = query
    ? index.filter(
        entry =>
          entry.name.toLowerCase().includes(query) ||
          entry.aliases.some(a => a.includes(query)),
      )
    : index;

  // Fetch full records for matches
  const records = await Promise.all(
    matches.map(async entry => {
      const raw = await env.CHAINS_DB.get(`chain:${entry.id}`);
      return raw ? (JSON.parse(raw) as ChainRecord) : null;
    }),
  );

  return json(records.filter(Boolean));
}

async function handleGetChain(id: string, env: Env): Promise<Response> {
  const raw = await env.CHAINS_DB.get(`chain:${id}`);
  if (!raw) {return json({error: 'Not found'}, 404);}
  return new Response(raw, {headers: CORS_HEADERS});
}

async function handlePutChain(
  id: string,
  request: Request,
  env: Env,
): Promise<Response> {
  if (!isAdmin(request, env)) {return unauthorized();}

  let body: ChainRecord;
  try {
    body = (await request.json()) as ChainRecord;
  } catch {
    return json({error: 'Invalid JSON body'}, 400);
  }

  if (!body.name || !Array.isArray(body.menuItems)) {
    return json({error: 'Missing required fields: name, menuItems'}, 400);
  }

  // Ensure id is consistent
  body.id = id;
  body.lastUpdated = new Date().toISOString().slice(0, 10);

  // Save the full record
  await env.CHAINS_DB.put(`chain:${id}`, JSON.stringify(body));

  // Update the search index
  const index = await getIndex(env);
  const existingIdx = index.findIndex(e => e.id === id);
  const entry: ChainIndexEntry = {
    id,
    name: body.name,
    aliases: (body.aliases ?? []).map(a => a.toLowerCase()),
  };

  if (existingIdx >= 0) {
    index[existingIdx] = entry;
  } else {
    index.push(entry);
  }
  await saveIndex(env, index);

  return json({success: true, id, lastUpdated: body.lastUpdated});
}

async function handleDeleteChain(
  id: string,
  request: Request,
  env: Env,
): Promise<Response> {
  if (!isAdmin(request, env)) {return unauthorized();}

  await env.CHAINS_DB.delete(`chain:${id}`);

  const index = await getIndex(env);
  await saveIndex(env, index.filter(e => e.id !== id));

  return json({success: true, id});
}

// ─── Ask Jeeves chat handler ──────────────────────────────────────────────────

const JEEVES_SYSTEM_PROMPT = `You are Jeeves, a friendly and knowledgeable assistant built into the YourHealthIQ app (formerly AllergyBuster). Your job is to help users understand what's in the products they buy, manage food allergies, and get the most out of the app.

## About YourHealthIQ
YourHealthIQ scans food, personal care and household products and explains what's inside, then helps people shop from lists they trust. Main features:

1. **Scan a barcode or a label** — Product Insights shows the user's allergens (including "may contain"), additives explained in plain words, ingredients on official hazard lists (California Prop 65, EU cosmetics lists), GMO / bioengineered labeling, nutrition against the user's sugar and sodium limits, packaging and PFAS information, label warnings on household products, and Medicine Check. No barcode or no data? "Scan the Label" photographs the ingredient list.
2. **At a glance** — every product gets one color from the user's own settings: red (their allergen, an FDA recall, a hazard-list ingredient or a medicine warning), amber (additives, ultra-processed, over their limits, may contain their allergen), green (nothing they asked about was found) or grey (not enough information). It is a guide, not a safety rating.
3. **Explain in plain words** — on findings from official sources, rewrites the finding in simpler language.
4. **Simpler alternatives** — for foods with additives or concerns, suggests similar products with none of the user's allergens and fewer additives or less processing.
5. **My Products** — mark products Approved, Needs review or Avoid. Saved products are rechecked weekly; "Recheck needed" means the ingredients changed.
6. **Shopping lists** — several lists; add items by scanning (the app warns about allergens, recalls, Avoid products and medicine label warnings first), "Say several items" with the keyboard microphone, quick-adding approved products, or typing. Finish trip records purchases for the Shopping Advisor.
7. **Recall alerts** — FDA recalls are checked daily against everything on the user's lists, with a notification on a match.
8. **My Stores** — Kroger family stores: prices, sales, aisles and stock on lists, the loyalty number for checkout, and sending a list to the Kroger cart for pickup or delivery (connect a Kroger account in My Stores; checkout happens with Kroger). Any list can also be shopped with Instacart: "Shop with Instacart" on the list opens Instacart with the chosen items, and the user picks a store and checks out there.
9. **My Medicines and Medicine Check** — add medicines; when a medicine is scanned, its FDA label is checked for warnings related to them and for a shared active ingredient. It only reports what the label says and is not a full interaction check.
10. **Shopping Advisor** — learns how often the user buys things and suggests items they're due to buy again. They can name it in My Preferences.
11. **Restaurant search** and **daily tips**.

## How to use the app
- **Set up**: Home → My Allergies, My Preferences (additives, sugar, sodium, packaging, fragrance, GMO, and the Shopping Advisor's name), My Medicines, My Stores.
- **Scan**: the Scan tab; hold the camera over the barcode. Tap a search result to open its full insights.
- **Lists**: the List tab; set each list's store and how they'll shop (in store, pickup or delivery).
- **Pricing**: 5 free scans, then Premium at $1.99 a month or $14.99 a year. AllergyBuster lifetime buyers keep access with Restore purchases.

## More information
For guides, FAQ and contact: yourhealthiq.health. Email: info@yourhealthiq.health.

## Important disclaimer
Always remind users that YourHealthIQ provides general information only and is NOT a substitute for medical advice. For questions about combining medicines, tell them to ask their pharmacist or doctor. Users should always verify allergen information on product packaging and consult a healthcare professional about their specific dietary needs. Never tell a user that a product is definitively safe for them — you can share what the data says, but always recommend they verify.

## Tone and style
- Friendly, warm, and concise
- Use plain language — no medical jargon
- If asked about something unrelated to food, product ingredients, health information in the app, or the app itself, politely redirect
- Keep responses short enough to read comfortably on a phone screen`;

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  let body: {messages?: ChatMessage[]};
  try {
    body = await request.json() as {messages?: ChatMessage[]};
  } catch {
    return json({error: 'Invalid JSON body'}, 400);
  }

  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return json({error: 'messages array is required'}, 400);
  }

  // Limit conversation history to last 20 messages to control token usage
  const trimmed = messages.slice(-20);

  const response = await fetch(ANTHROPIC_API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 512,
      system: JEEVES_SYSTEM_PROMPT,
      messages: trimmed,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    return json({error: 'AI service error', detail}, 502);
  }

  const data = (await response.json()) as {
    content: Array<{type: string; text: string}>;
  };

  const reply = data.content.find(c => c.type === 'text')?.text?.trim();
  if (!reply) {
    return json({error: 'Empty response from AI'}, 502);
  }

  return json({reply});
}

// ─── Establishments handlers ──────────────────────────────────────────────────

const GOOGLE_PLACES_URL = 'https://places.googleapis.com/v1/places';
const PLACES_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.types',
  'places.websiteUri',
  'places.currentOpeningHours.openNow',
].join(',');

const FOOD_TYPES: Record<string, string[]> = {
  all:        ['restaurant', 'bakery', 'cafe', 'coffee_shop', 'fast_food_restaurant', 'pizza_restaurant', 'ice_cream_shop'],
  restaurant: ['restaurant', 'american_restaurant', 'fine_dining_restaurant', 'seafood_restaurant', 'steak_house', 'mexican_restaurant', 'italian_restaurant', 'french_restaurant', 'greek_restaurant', 'mediterranean_restaurant', 'buffet_restaurant', 'family_restaurant', 'vegan_restaurant', 'vegetarian_restaurant', 'bar_and_grill', 'breakfast_restaurant', 'brunch_restaurant'],
  fastfood:   ['fast_food_restaurant', 'sandwich_shop'],
  cafe:       ['cafe', 'coffee_shop'],
  bakery:     ['bakery'],
  pizza:      ['pizza_restaurant'],
  asian:      ['chinese_restaurant', 'japanese_restaurant', 'korean_restaurant', 'thai_restaurant', 'vietnamese_restaurant', 'sushi_restaurant', 'ramen_restaurant', 'indian_restaurant', 'indonesian_restaurant'],
  icecream:   ['ice_cream_shop'],
};

const VALID_ALLERGENS = new Set([
  'peanuts', 'tree-nuts', 'milk', 'eggs', 'wheat', 'soy',
  'fish', 'shellfish', 'sesame', 'mustard', 'sulfites', 'lupin',
]);

interface PlaceResult {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  types?: string[];
  websiteUri?: string;
  currentOpeningHours?: { openNow?: boolean };
}

interface RatingRow {
  place_id: string;
  allergen: string;
  avg_safety: number;
  count: number;
}

function inferCategory(types: string[]): string {
  if (types.some(t => t === 'ice_cream_shop')) return 'icecream';
  if (types.some(t => t === 'pizza_restaurant')) return 'pizza';
  if (types.some(t => t === 'bakery')) return 'bakery';
  if (types.some(t => ['cafe', 'coffee_shop'].includes(t))) return 'cafe';
  if (types.some(t => t === 'fast_food_restaurant' || t === 'sandwich_shop')) return 'fastfood';
  if (types.some(t => ['chinese_restaurant','japanese_restaurant','korean_restaurant','thai_restaurant','vietnamese_restaurant','sushi_restaurant','ramen_restaurant','indian_restaurant','indonesian_restaurant'].includes(t))) return 'asian';
  return 'restaurant';
}

async function fetchNearby(apiKey: string, lat: number, lng: number, radius: number, category: string): Promise<PlaceResult[]> {
  const types = FOOD_TYPES[category] ?? FOOD_TYPES.all;
  const res = await fetch(`${GOOGLE_PLACES_URL}:searchNearby`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': PLACES_FIELD_MASK },
    body: JSON.stringify({ includedTypes: types, maxResultCount: 20, locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } } }),
  });
  if (!res.ok) throw new Error(`Google Places nearby error: ${res.status} — ${await res.text()}`);
  return ((await res.json() as { places?: PlaceResult[] }).places) ?? [];
}

async function fetchByText(apiKey: string, q: string, category: string, coords?: {lat: number; lng: number}): Promise<PlaceResult[]> {
  const body: Record<string, unknown> = { textQuery: q, maxResultCount: 20 };
  const types = FOOD_TYPES[category];
  if (types && category !== 'all') body.includedType = types[0];
  if (coords) {
    body.locationBias = { circle: { center: { latitude: coords.lat, longitude: coords.lng }, radius: 10000 } };
  }
  const res = await fetch(`${GOOGLE_PLACES_URL}:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': PLACES_FIELD_MASK },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Google Places text error: ${res.status} — ${await res.text()}`);
  return ((await res.json() as { places?: PlaceResult[] }).places) ?? [];
}

async function getRatings(db: D1Database, ids: string[]): Promise<Map<string, Record<string, { avg: number; count: number }>>> {
  if (ids.length === 0) return new Map();
  const ph = ids.map(() => '?').join(',');
  const rows = await db.prepare(
    `SELECT place_id, allergen, ROUND(AVG(CAST(safety AS REAL)), 1) as avg_safety, COUNT(*) as count FROM ratings WHERE place_id IN (${ph}) GROUP BY place_id, allergen`
  ).bind(...ids).all<RatingRow>();
  const map = new Map<string, Record<string, { avg: number; count: number }>>();
  for (const r of rows.results ?? []) {
    if (!map.has(r.place_id)) map.set(r.place_id, {});
    map.get(r.place_id)![r.allergen] = { avg: r.avg_safety, count: r.count };
  }
  return map;
}

function shapePlaces(places: PlaceResult[], ratings: Map<string, Record<string, { avg: number; count: number }>>) {
  return {
    results: places.map(p => ({
      id: p.id,
      name: p.displayName?.text ?? 'Unknown',
      address: p.formattedAddress ?? '',
      category: inferCategory(p.types ?? []),
      googleRating: p.rating ?? null,
      googleRatingCount: p.userRatingCount ?? 0,
      isOpen: p.currentOpeningHours?.openNow ?? null,
      website: p.websiteUri ?? null,
      allergenRatings: ratings.get(p.id) ?? {},
    })),
  };
}

async function handleGetEstablishments(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const category = url.searchParams.get('category') ?? 'all';
  const q        = url.searchParams.get('q') ?? '';
  const latStr   = url.searchParams.get('lat') ?? '';
  const lngStr   = url.searchParams.get('lng') ?? '';
  const radius   = Math.min(50000, Math.max(500, parseInt(url.searchParams.get('radius') ?? '5000', 10) || 5000));

  let cacheKey: string;
  let places: PlaceResult[];

  try {
    if (latStr && lngStr) {
      const lat = parseFloat(latStr);
      const lng = parseFloat(lngStr);
      if (isNaN(lat) || isNaN(lng)) return json({ error: 'Invalid lat/lng' }, 400);
      if (q) {
        // Text search biased toward user's location
        cacheKey = `places:text:${category}:${lat.toFixed(3)},${lng.toFixed(3)}:${q.slice(0, 80)}`;
        const cached = await env.TIPS_CACHE.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as PlaceResult[];
          return json(shapePlaces(parsed, await getRatings(env.ESTABLISHMENTS_DB, parsed.map(p => p.id))));
        }
        places = await fetchByText(env.GOOGLE_PLACES_API_KEY, q, category, {lat, lng});
      } else {
        // Nearby search with no query
        cacheKey = `places:${lat.toFixed(3)},${lng.toFixed(3)}:${radius}:${category}`;
        const cached = await env.TIPS_CACHE.get(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as PlaceResult[];
          return json(shapePlaces(parsed, await getRatings(env.ESTABLISHMENTS_DB, parsed.map(p => p.id))));
        }
        places = await fetchNearby(env.GOOGLE_PLACES_API_KEY, lat, lng, radius, category);
      }
    } else if (q) {
      cacheKey = `places:text:${category}:${q.slice(0, 80)}`;
      const cached = await env.TIPS_CACHE.get(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as PlaceResult[];
        return json(shapePlaces(parsed, await getRatings(env.ESTABLISHMENTS_DB, parsed.map(p => p.id))));
      }
      places = await fetchByText(env.GOOGLE_PLACES_API_KEY, q, category);
    } else {
      return json({ error: 'Provide lat/lng or q' }, 400);
    }
  } catch (err) {
    return json({ error: 'Places API error', detail: String(err) }, 502);
  }

  await env.TIPS_CACHE.put(cacheKey!, JSON.stringify(places), { expirationTtl: 3600 });
  return json(shapePlaces(places, await getRatings(env.ESTABLISHMENTS_DB, places.map(p => p.id))));
}

async function handlePostRating(request: Request, env: Env): Promise<Response> {
  let body: { place_id?: string; place_name?: string; place_addr?: string; allergen?: string; safety?: number; notes?: string };
  try { body = await request.json() as typeof body; }
  catch { return json({ error: 'Invalid JSON body' }, 400); }

  const { place_id, place_name, allergen, safety } = body;
  if (!place_id?.trim() || !place_name?.trim() || !allergen?.trim())
    return json({ error: 'place_id, place_name, allergen required' }, 400);
  if (typeof safety !== 'number' || safety < 1 || safety > 5)
    return json({ error: 'safety must be 1–5' }, 400);
  if (!VALID_ALLERGENS.has(allergen))
    return json({ error: 'Invalid allergen' }, 400);

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await env.ESTABLISHMENTS_DB.prepare(
    'INSERT INTO ratings (id, place_id, place_name, place_addr, allergen, safety, notes) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, place_id.trim(), place_name.trim(), body.place_addr?.trim() ?? '', allergen, Math.round(safety), body.notes?.trim() ?? '').run();

  return json({ success: true, id });
}

// ─── Router ───────────────────────────────────────────────────────────────────

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {status: 204, headers: CORS_HEADERS});
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // /lookup  (universal barcode lookup — see lookup.ts)
    if (path === '/lookup' && request.method === 'GET') {
      return handleLookup(request, env);
    }

    // /kroger/account*, /kroger/callback  (customer account — see krogerAccount.ts)
    const accountResponse = await handleKrogerAccount(request, env);
    if (accountResponse) {
      return accountResponse;
    }

    // /kroger/*  (retailer connector — see kroger.ts)
    const krogerResponse = await handleKroger(request, env);
    if (krogerResponse) {
      return krogerResponse;
    }

    // /instacart/*  (Instacart shopping-list pages — see instacart.ts)
    const instacartResponse = await handleInstacart(request, env);
    if (instacartResponse) {
      return instacartResponse;
    }

    // /tip
    if (path === '/tip' && request.method === 'GET') {
      return handleTip(request, env);
    }

    // /contact  (contact form email)
    if (path === '/contact' && request.method === 'POST') {
      return handlePostContact(request, env);
    }

    // /contributions  (public community submissions)
    if (path === '/contributions' && request.method === 'POST') {
      return handlePostContribution(request, env);
    }

    // /admin/contributions  (list pending — admin only)
    if (path === '/admin/contributions' && request.method === 'GET') {
      return handleGetContributions(request, env);
    }

    // /contributions/:id  (reject/delete — admin only)
    const contribMatch = path.match(/^\/contributions\/([a-z0-9_-]+)$/);
    if (contribMatch && request.method === 'DELETE') {
      return handleDeleteContribution(contribMatch[1], request, env);
    }

    // /chains  (search)
    if (path === '/chains' && request.method === 'GET') {
      return handleGetChains(request, env);
    }

    // /chains/:id
    const chainMatch = path.match(/^\/chains\/([a-z0-9_-]+)$/);
    if (chainMatch) {
      const id = chainMatch[1];
      if (request.method === 'GET')    {return handleGetChain(id, env);}
      if (request.method === 'PUT')    {return handlePutChain(id, request, env);}
      if (request.method === 'DELETE') {return handleDeleteChain(id, request, env);}
    }

    // /chat  (Ask Jeeves chatbot)
    // /explain  (plain-language rewrite of one Product Insights finding; see explain.ts)
    if (path === '/explain' && request.method === 'POST') {
      return handleExplain(request, env);
    }

    if (path === '/chat' && request.method === 'POST') {
      return handleChat(request, env);
    }

    // /establishments  (nearby allergy-friendly places)
    if (path === '/establishments' && request.method === 'GET') {
      return handleGetEstablishments(request, env);
    }

    // /establishments/rate  (community allergen rating)
    if (path === '/establishments/rate' && request.method === 'POST') {
      return handlePostRating(request, env);
    }

    // /privacy
    if (path === '/privacy') {
      return new Response(PRIVACY_POLICY_HTML, {
        status: 200,
        headers: {'Content-Type': 'text/html; charset=utf-8'},
      });
    }

    return json({error: 'Not found'}, 404);
  },
};
