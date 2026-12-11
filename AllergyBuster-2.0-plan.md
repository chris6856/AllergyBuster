# AllergyBuster 2.0 — Upgrade Plan

**Goal:** Grow AllergyBuster from a food allergy scanner into a product intelligence and shopping companion (Scan → Understand → Approve → Shop) **without regressing anything 1.x users rely on** (barcode scan, label photo OCR, product search, restaurant/chain lookup, Ask Jeeves, lifetime unlock).

**Pillars:** Know What's Inside · Decide What Matters · Remember What You Trust

**Status as of 2026-11-15:** v1.1.10 (build 37). Planning only, no 2.0 code yet.

> **Done 2026-12-04:** "At a glance" bar on every product (red = user's allergen / recall / hazard list / medicine or label warning; amber = any additives, NOVA 4, over limits, may contain user's allergen, other cautions; green; grey = no ingredient list; "based on your settings, not a safety rating") and "Simpler alternatives" for amber/red foods (Search-a-licious category search, what-it-is categories before form categories, shortlist by text-detected additives/NOVA, then full records re-fetched so allergens incl. may-contain are verified; user's approved products first; opening one doesn't use a free scan). Found: OFF /cgi/search.pl now often returns an "account required" page to anonymous apps; product text search now falls back to Search-a-licious before Edamam.
> **Done 2026-12-04:** additive improvements (plain-language notes for ~50 common additives, most-specific code only, additives found by name / E-number / U.S. wording such as Red 40 in ingredient text; checked on 138 real U.S. products, 3 false matches fixed). Rebuild Android AAB and the Codemagic iOS build before uploading.

---

## 0. Where the current codebase stands (gap analysis)

| 2.0 needs | Today | Gap |
|---|---|---|
| Saved allergy profile | None. Results show every detected allergen | **Must build first.** Everything personalised depends on it |
| Unified product record | `NormalizedProduct` {id, name, brand, image, allergens, ingredientsText, source} | Add category, GTIN, nutrition, additives, packaging, data completeness, snapshot hash |
| Multi-category lookup | OFF food endpoint + Edamam fallback (`productService.ts`) | Add `product_type=all` lookup, Open Beauty Facts / Open Products Facts |
| Local persistence | AsyncStorage flags only (`isPurchased`, `scanCount`, …) | A real local store for products, approvals, lists (SQLite) |
| Backend | Cloudflare Worker: tips, chains (KV), chat (Claude), establishments (D1) | Add ingredient-evidence tables, Kroger OAuth/token proxy, product cache |
| User identity | None (anonymous device) | Anonymous device ID now. Optional Sign in with Apple/Google later for sync and family plan |
| Monetisation | $7.99 lifetime, hard paywall after 5 scans gating the **whole** tab navigator (`MainGate`) | Paywall must not lock the list/pantry. See §6 |
| Navigation | Home · Scan · Photo · Search · Jeeves | Restructure (see §3) |

---

## 1. Key decisions (recommended defaults, change if you disagree)

1. **Categories: architect for all three from day one, ship in tiers.**
   - *Food & beverage*: full analysis at launch (data is strong: OFF allergens, additives, NOVA, nutrition).
   - *Personal care / cosmetics*: launch with ingredient (INCI) explanations + fragrance/sensitizer flags via Open Beauty Facts + label photo. Coverage is thinner, so the flow leans on photos.
   - *Household cleaners*: launch as **identify + label photo + disclosed-warning/fragrance flags**, labelled "Beta". US law doesn't require full ingredient disclosure for most cleaners (CA SB 258 and NY are partial exceptions), so the honest answer is often "Insufficient information".
2. **No health score.** Use only the four evidence statuses: *Documented · Potential concern · Insufficient information · Reviewed, no identified concern*. Never "toxin-free", "safe", or "chemical-free".
3. **Evidence comes from authoritative APIs and datasets, not hand-written content** (decided 2026-11-15). Household cleaners are the exception: their *product ingredient lists* are curated by hand because no product API covers them, but the hazard data for those ingredients still comes from the same sources as everything else (see §2.4). Claude only *phrases* explanations from those records and never introduces a concern that isn't in them.
4. **Flag anything toxic or harmful, always with its source.** Every ingredient goes through the hazard lookup in §2.4. A hit is shown as a hazard alert naming the classifying body ("Listed under California Prop 65 as a carcinogen", "GHS H317: may cause an allergic skin reaction (ECHA)"). One short line explains that a hazard classification describes the substance, not the dose in this product. That keeps alerts strong and also defensible in App Store review.
5. **Three separate states per product** (from your notes, kept as-is): user approval decision ≠ last analysis snapshot ≠ current info status. A product stays approved but gets flagged "Recheck needed" when its snapshot changes.
6. **Local-first.** Pantry, approvals, preferences and lists live on-device (SQLite). The server keeps only shared reference data (ingredient evidence, product cache) and retailer tokens. That keeps privacy simple and avoids account work in Phase 1.
7. **Retailer layer is capability-based.** One `RetailerConnector` interface; Kroger is the first implementation. Affiliate status never influences analysis results or ordering of "meets your preferences".
8. **Price comparison across stores: defer to Phase 4**, and decide after real Kroger data shows how reliable store-level pricing is.
9. **Release order (decided):** Phase 0 ships as **1.2**. Phase 1 ships as **2.0**. Categories launch tiered (food full, personal care full ingredient analysis, household beta).
10. **Pricing (decided):** keep lifetime unlock and add a **Plus subscription** (see §6).

---

## 2. Architecture

```
Mobile app (React Native)
 ├─ Profile & Preferences      (local)
 ├─ Product Intelligence client ── analyzers: food | personalCare | household
 ├─ Pantry (approvals, snapshots, lists)   (local SQLite)
 └─ Retailer client ───────────┐
                               ▼
Cloudflare Worker (existing, extended)
 ├─ /lookup   universal barcode → OFF/OBF/OPF/Edamam, normalised + cached (KV)
 ├─ /evidence ingredient reference + evidence (D1)
 ├─ /explain  grounded Claude explanations (existing chat infra)
 └─ /retailers/kroger/*  OAuth code exchange, token refresh, product search, cart add
```

**Why the worker handles Kroger:** the OAuth authorization-code exchange needs the client secret, which can't ship in the app. The worker stores refresh tokens (encrypted, keyed by anonymous device ID) and the app only gets short-lived access, or the worker makes the calls on the app's behalf.

### 2.1 App data model (local SQLite, mirrored types in `src/types/`)

| Table | Key fields |
|---|---|
| `allergy_profile` | allergen keys (from `ALLERGEN_TAG_MAP`), severity, include traces? (bool) |
| `user_preference` | key (additives, added_sugar, sodium, pfas_packaging, fragrance, …), enabled, threshold |
| `product` | gtin (PK), name, brand, image, category (`food`/`personal_care`/`household`), source, info_status, last_fetched |
| `product_snapshot` | gtin, ingredients_text, allergens, additives, nutrition JSON, packaging JSON, **content_hash**, captured_at, origin (`api`/`photo`) |
| `product_approval` | gtin, status (`approved`/`needs_review`/`avoid`), snapshot_id approved against, note, decided_at |
| `shopping_list` / `shopping_list_item` | list name, recurring?; item gtin, qty, checked, retailer_product_id |
| `retailer_connection` | retailer, connected_at, store/location id (no tokens on-device) |
| `retailer_product` / `retailer_offer` | gtin↔retailer SKU, URL; price, promo, availability, location, checked_at |

**Recheck rule:** if the newest snapshot's `content_hash` ≠ the hash the approval was made against → show "Recheck needed" on the pantry card and list item. Never auto-revoke and never auto-approve.

### 2.2 Server reference data (worker D1, new migrations)

- `product_category`, `ingredient_reference` (canonical name, synonyms, E-number/INCI/CAS, category scope)
- `ingredient_evidence` (ingredient_id, source_id, concern type, hazard class/code, evidence_status, severity, summary, source URL, source version/date, fetched_at)
- `evidence_source` (id, name, type `bulk`/`live`, license, refresh cadence, last_ingested_at)
- `household_product` (gtin, ingredients, disclosure URL, SDS URL, curated_by, reviewed_at): hand-curated, household cleaners only
- `retailer` (id, capabilities JSON: search, upc_match, store_price, cart_add, checkout_handoff)

`ingredient_reference` is seeded from the OFF additives/ingredients taxonomies, CosIng and the existing `ALLERGEN_KEYWORDS`. `ingredient_evidence` is filled by the ingestion jobs in §2.4, with nothing written by hand.

### 2.4 Hazard & evidence pipeline (API-based)

**Step 1: resolve each ingredient to an identity.** Normalise the label text (lowercase, strip percentages and parentheses, split on commas, map "E-numbers", INCI and common synonyms). Then resolve it to a canonical ID + **CAS number** using the OFF taxonomy → CosIng → PubChem synonym search, cached in `ingredient_reference`. Unresolved names are logged to a review queue, and the product shows them as "Insufficient information".

**Step 2: look up hazards by CAS / ID across these sources:**

| Source | What it gives | Access | Mode |
|---|---|---|---|
| Open Food Facts additives taxonomy | E-numbers, EFSA evaluations, overexposure-risk flags | API / taxonomy JSON | bulk, weekly |
| PubChem (NIH) PUG REST / PUG View | GHS hazard codes (H-statements) and signal words aggregated from ECHA and others, plus synonyms→CAS | Free, no key, rate-limited | live + cache 90 days |
| EPA CompTox (CTX) APIs | Hazard and toxicity values, DSSTox identities | Free API key | live + cache |
| California Prop 65 list (OEHHA) | Carcinogen / reproductive toxicant listings | CSV download | bulk, monthly |
| IARC Monographs classifications | Group 1 / 2A / 2B carcinogens | List download | bulk, quarterly |
| EU CosIng (Annex II banned, Annex III restricted, fragrance allergens) | Cosmetic bans, restrictions, the 26 fragrance allergens | Dataset download | bulk, quarterly |
| FDA Substances Added to Food inventory + openFDA enforcement | Regulatory status; food recalls by product | Download / openFDA API | bulk monthly; recalls daily |
| EPA Safer Choice Ingredient List | "Safer chemical" ingredients for cleaners (shown as positive context only) | Download | bulk, quarterly |
| EPA PFAS lists (CompTox PFAS master list) | Whether an ingredient is a listed PFAS | via CTX / download | bulk, quarterly |

**Step 3: assign a severity tier** (shown as alert level, never as a score):

| Tier | Triggers |
|---|---|
| **High-hazard alert** | IARC Group 1/2A, Prop 65 listed, EU Annex II (banned in cosmetics), listed PFAS, GHS acute toxicity / carcinogenicity / reproductive toxicity H-codes (H300s, H340, H350, H360) |
| **Hazard noted** | IARC 2B, GHS sensitiser or irritant (H317, H334, H315, H319), EU Annex III restricted, EU fragrance allergens, EFSA overexposure risk |
| **Matches your preferences** | User-selected preference hits (added sugar, sodium, fragrance, specific additives) |
| **No identified concern** | Resolved ingredient with no hits in any source (worded "No concerns found in [n] sources checked") |

Allergen matches from the user's profile stay a separate, always-first section, and are never mixed into hazard tiers.

**Household cleaners:** product ingredient lists come from manufacturer disclosure pages (CA SB 258 / NY requirements), SDS sheets and label photos, entered into `household_product`. Those ingredients then run through the same Steps 1–3. Evaluate the Consumer Product Information Database (CPID, commercial licence) as a way to cut the hand-entry work.

**Implementation:** a Worker Cron Trigger runs the bulk ingests into D1. Live lookups (PubChem, CTX) happen on first sight of a CAS number, with results cached and rate-limited. Each evidence row stores its source version, so when a list updates, the recheck rule (§2.1) can flag pantry products affected by it.

### 2.3 Code restructuring

- `types/product.ts` → `ProductRecord` (superset of `NormalizedProduct`; keep an adapter so existing screens keep working during migration).
- `services/productService.ts` → `lookupProduct(gtin)` calling worker `/lookup` (fall back to direct OFF/Edamam if the worker is down, as today).
- New `services/analysis/` with `analyzeFood`, `analyzePersonalCare`, `analyzeHousehold`, each returning `InsightSection[]` (Allergy Check, Ingredients & Additives, PFAS & Packaging, Nutrition, Fragrance/Warnings), every finding carrying an evidence status + source.
- `utils/ocrAllergenExtractor.ts`: keep it; add an ingredient-list extractor so photo scans produce a `product_snapshot` too.
- New `services/retailers/RetailerConnector.ts` interface + `kroger.ts`.

---

## 3. Navigation & UX

**New tabs:** Home · **Scan** (barcode / photo / search as a segmented control; merges 3 tabs) · **My Products** · **List** · Ask Jeeves

- Restaurant/chain search moves under Home ("Eating out") so it keeps working with one fewer tab.
- **Product Insights screen** replaces `ScanResultScreen` / `PhotoResultScreen` result bodies: header → Allergy Check (always first, unchanged logic) → other sections in preference order → decision bar *Approve · Needs review · Avoid · Add to list*.
- **Onboarding v2:** "What matters to you?" Allergy profile (optional, skippable for non-allergy users) + preferences toggles. Existing users get a one-time "Set up your profile" card on Home; their current behaviour (show all allergens) stays the default until they do.
- **Disclaimer update:** extend to non-food products, evidence statuses, and "approval is your choice, not a safety certification". Bump the disclaimer version so users re-accept.

---

## 4. Phased delivery

### Phase 0 — Foundations (no visible 2.0 yet; can ship as 1.2)
- [x] 0.1 Allergy profile screen + storage; Allergy Check highlights *your* allergens (others shown muted). Also fixed false positives: short keywords ("til" in tortilla/lentils/distilled → Sesame; "oat" in coat/goat) and plant butters (peanut/cocoa/shea/apple butter, butternut → Milk)
- [x] 0.2 SQLite via `@op-engineering/op-sqlite` 18.2.5 (pinned; 19.x too new). `src/storage/` = db.ts + versioned migrations (PRAGMA user_version, one transaction each) + profileStore. Schema v1: `profile` + `profile_allergen` (multi-profile ready for family plan). Phase 1 tables get added as new migrations when built. **Decision:** simple flags (`isPurchased`, `scanCount`, `onboardingSeen`, …) stay in AsyncStorage; moving purchase state carries paywall risk and gains nothing. *Native build still to be verified on device.*
- [x] 0.3 `ProductRecord` (superset of `NormalizedProduct`, so 1.x screens need no adapter): gtin, category (`food`/`personal_care`/`household`/`other` from OFF `product_type` + category tags), additives, labels, ingredients analysis, NOVA, packaging, nutrition per 100 g + per serving (incl. added sugars), data completeness, source timestamps. **Safety fixes:** Edamam ingredients now read from `foodContentsLabel` (the code read a non-existent `ingredientsText` and scanned the product *name*); products with no ingredient/allergen data now show "No Ingredient Information" instead of "No Allergens Found ✓". OFF search results now keyed by barcode (were all keyed by the query string). Barcode lookup now returns a recognised product even when no source has ingredients (shown as "No Ingredient Information"); such results don't use a free scan
- [x] 0.4 Worker `/lookup?barcode=[&locationId=]` (`worker/src/lookup.ts`): one OFF request with `product_type=all`; OFF redirects to Open Beauty Facts / Open Products Facts and the final URL identifies the source. Food records without ingredients fall back to Edamam (food-only, key now a Worker secret). UPC-E expanded. KV cache 24 h found / 6 h not-found. Optional Kroger match per store. Returns the raw source record; the app normalises it (one mapping implementation). App calls the Worker first and falls back to direct OFF/Edamam if it's unreachable. Tested locally against live OFF/OBF/OPF (Cheerios, dish soap, shampoo, Nivea, Coke UPC-E). Also: HTML entities decoded in ingredients; category tags matched case-insensitively. *Edamam fallback path not live-tested (no qualifying barcode found).*
- [ ] 0.5 Anonymous device ID (uuid in secure storage)
- [ ] 0.6 Tests: allergen parser + profile matching regression suite (protects 1.x behaviour)

### Phase 1 — Product Intelligence + Approved Pantry

**Release 1.3.0 (iOS build 39, Android versionCode 40): built 2026-11-20, awaiting device testing.** Commits f996958 → 8b52079.

- [x] M1 (1.9) Data layer: migration v2 (product, product_snapshot with content hash, product_approval, shopping_list(_item), user_preference); pantry/list/preference stores; "Recheck needed" when ingredients/allergens/additives change after a decision (decision kept)
- [x] M2 (1.1) My Preferences: additives, added sugar / sodium per-serving limits (defaults = FDA "high", 20% DV), PFAS/packaging, fragrance
- [x] M3 (1.3–1.5, partial) Analysis: Allergy Check; additives from bundled OFF additives taxonomy (`scripts/build-additives-data.mjs`; EFSA evaluation date/link, EFSA overexposure risk → potential concern); nutrition vs limits + NOVA; PFAS & packaging (always "insufficient information" until M8); fragrance + EU Annex III fragrance allergens (original 26); household label warnings (signal words). Hazard tiers from regulatory lists → M8
- [x] M4 (1.6) Product Insights screen + decision bar (Approved / Needs review / Avoid / Add to list, recheck banner + confirm)
- [x] M5 (1.7, 1.8) My Products (status/category/recheck filters, saved-product view, check for updates, remove); Shopping List (multiple lists, free text, quantities, check-off, finish trip, quick-add from approved)
- [x] M6 (1.11) Tabs: Home · Scan (Barcode / Label / Search via ScanModeBar) · My Products · List · Ask Jeeves
- [x] M7 (1.11, 1.12) Scan-only paywall (scan, product + restaurant search and Ask Jeeves locked after 5 lifetime scans; everything else open), Restore on locked screens, disclaimer text for all product types, onboarding v2 ("What's new" once for existing users, with disclaimer and set-up button)
- [ ] 1.3 release: device test checklist, store text, privacy policy note on `/lookup`, screenshots

**Release 2.0 (hazard intelligence):**
- [~] M8 (EU Annex II/III/V + Prop 65 done 809c48f, e6c10c8; pending: EPA PFAS + Safer Choice (CTX API key requested), IARC terms, attribution screen) (1.2a–f) Hazard pipeline: D1 tables; ingredient → CAS resolver (OFF taxonomy → CosIng → PubChem) with unresolved queue; data built by scripts (Workers CPU limits) for Prop 65, IARC, CosIng Annex II/III (+ 2023/1545 fragrance allergens), EPA PFAS list, Safer Choice; live PubChem GHS / EPA CTX; severity tiers; `/evidence`; attribution screen; licence review per source
- [~] M9 (label photo → product done ae9929f; optional contribution back to OPF remains) (1.5, 1.5a revised) Household ingredients automated: OPF via `/lookup`, ingredient list OCR'd from the user's label photo saved as the product's snapshot (and household warnings from the photo); optional contribution back to OPF
- [x] GMO / bioengineered section (food, owner request 2026-12-03): label claims from Open Food Facts tags (en:no-gmos incl. Non-GMO Project, en:organic incl. USDA/EU, en:contains-gmos), the U.S. bioengineered disclosure in ingredient text, "non-GMO" wording in ingredient text, and ingredients named after the main crops on USDA's List of Bioengineered Foods (corn, soy, canola, sugar beet, cotton) as "may contain" (information, never stated as GMO; ambiguous derivatives like sugar, dextrose and vegetable oil not flagged). No safety claims. Preference `gmo`, default on; Explain in plain words enabled.
- [~] M10 (1.10) Grounded explanations (Claude phrases evidence records only; cached per ingredient). Built 2026-12-02: "Explain in plain words" on findings that cite an official source in Hazards, Additives, Packaging and Fragrance (never Allergy or Medicines: exact wording matters). Worker POST /explain (worker/src/explain.ts, claude-haiku-5-5): rewrites only the finding's text; a grounding check rejects any reply with a number not in the input (then the app keeps the source text); KV cache 30 days per finding. Shown with "AI-written summary… the source wording is what counts". Privacy policy updated. TODO: **Worker deploy (needs owner OK)**; device test; consider pre-generating summaries for the hazard list
- [ ] Review Edamam (2026-11-21): plan allows ~5 requests/min shared by the Worker and the app's direct fallback; since the Kroger catalog fallback, Edamam rarely adds data. Measure its hit rate in 1.3, then consider dropping it from barcode lookups (saves the fee and removes the limit risk)
- [~] Recall alerts (built 2026-12-01; **owner: recalls only matter for items on our shopping lists**): the app downloads openFDA food + drug enforcement reports (first 12 months, then daily with a 7-day overlap; pruned after 400 days), stored on the device (migration v5). Matched to list items by exact barcode only: a number counts as a barcode only right after a UPC/GTIN/barcode label and with a valid check digit (lot numbers in real recalls pass check digits by chance), plus NDC codes. Shown on the list item (recall number, class, status, reason), a banner on the list, a scan-to-list warning, and one notification per new match. No server or Worker changes. TODO: USDA FSIS meat/poultry recalls (no UPCs in their feed; would need name matching, so not yet); device test; privacy policy line done 2026-12-01.
- [~] Weekly recheck of saved products (built 2026-12-01): on app launch/foreground, at most once a week, up to 40 saved products (list items first, then least recently refreshed) are looked up again via the Worker only (no direct Edamam calls in the background; if the Worker is down the run stops and retries next launch). A lookup is compared only with the previous lookup snapshot, never with a label photo, so photographed products aren't falsely flagged. Changed data → new snapshot → "Recheck needed" on decided products (decision kept) and one notification. TODO: device test; true background fetch (app closed) would need react-native-background-fetch / BGTaskScheduler, deferred: the open-the-app trigger is enough for now
- [~] M11 (app built 2026-12-03: `premium_monthly` / `premium_yearly` via react-native-iap 15 `type: 'subs'` (Android uses the base plan's offer token); premium = 1.x `lifetime_unlock` (grandfathered, restorable) or an active subscription re-checked with the store at each launch, cached and trusted 7 days offline; shared paywall (`SubscriptionOffer`) in TrialLockedView with yearly/monthly, "Save N%", auto-renew/cancel disclosure, Terms of Use (Apple EULA on iOS) and Privacy links, Restore; Preferences shows Premium status + Manage/cancel link. Free tier unchanged (5 lifetime scans). **Owner TODO:** create the two subscriptions in App Store Connect (one group) and Play Console (one auto-renewing base plan each), prices $1.99 / $14.99; stop selling lifetime_unlock but keep the SKU for restores; sandbox-test purchase, restore, cancel and lapse on both platforms) Subscription (decided 2026-11-20, launches with 2.0): **two plans only: $1.99/month or $14.99/year. The $7.99 lifetime unlock is dropped for new users** (remove the `lifetime_unlock` offer from the paywall; keep the SKU active for restores). Existing lifetime buyers keep full access (grandfathered). Paid value: monitoring (background recheck + recalls), hazard intelligence, Ask Jeeves (with a monthly usage cap), later Kroger. Decide: free tier 5 lifetime scans vs 5 per month (test). Check competitor pricing before setting final prices. Needs: subscription products in App Store Connect / Play Console, react-native-iap subscription flow, paywall with terms + manage-subscription link, entitlement check replacing `isPurchased`

**Release 2.0 shopping features (owner notes, 2026-11-25):**
- [x] M12 (a04c9cd) **Multiple named shopping lists, complete.** 1.3 already has multiple named lists (create, delete by long-press). Add: rename, reorder, duplicate a list (e.g. "Weekly groceries", "Costco run", "Holiday baking"), optional icon/color. Small.
- [~] M13 (data + UI done 2026-12-02: migration v6 `shopping_list.store_id` / `fulfilment`; per-list sheet with In store / Pickup / Delivery; copied on duplicate. TODO: used when sending to the Kroger cart) **Pickup or delivery per list.** Each list can optionally be marked *In store*, *Pickup* or *Delivery*, with its preferred store. Used when a list is sent to a retailer's cart (Kroger's cart API takes a pickup/delivery modality per item; verify for each retailer). Depends on M15 / Phase 2 retailer connections. Data: `shopping_list.fulfilment`, `shopping_list.store_id`.
- [x] M14 (c3250f3) **Scan items straight to a list.** From a list, tap *Scan to list*: continuous barcode scanning where each scan is added to that list, with a compact allergy/decision check per item (warns on your allergens, *Avoid* products and *Recheck needed*). Reuses `/lookup`. Decide whether list-mode scans count toward free scans (subscription gating, M11).
- [~] M15 (done 2026-12-02 except other retailers: My Stores screen (Home link) finds Kroger family stores by ZIP and saves several on the device; each list can be set to a store; list items show price, sale, aisle and stock there via new Worker `GET /kroger/prices` (batched, up to 50 Kroger IDs per call, store-internal short codes ignored; not cached in KV, app caches 1 h). **Worker not yet deployed with /kroger/prices.**) **Multiple stores.** Save several stores (Kroger first; others through the retailer connector framework, website copy says "more retailers over time"). Assign a list to a store; show that store's price and availability per item. Later: compare a whole list's cost across stores (Phase 4).
- [~] M16 (part 1 done f325e4f: purchase history recorded on Finish trip; **part 2 done 2026-12-01**: on-device restock suggestions. Turn = median gap between purchase days (needs 2+ shopping days); suggested at 85% of the turn, dropped after 4 turns unbought, skipped if already on a list; "Not now" snoozes half a turn and stretches that item's turn 25% per dismissal (max ×3) until bought again; card on the shopping list below the warnings; advisor name + on/off in Preferences. TODO: device test; optional Claude phrasing; decide whether advisor and Ask Jeeves merge) **Shopping Advisor (named in your profile).** The user names their advisor in profile settings. It learns each product's *turn* (typical days between purchases) from purchase history and suggests replenishment: e.g. "Milk: you usually buy it every 6 days; last bought 7 days ago. Add it?" Suggestions appear when building a list or before a trip, with one-tap add and *not now* (which it learns from). Needs purchase history: record each ticked item when a trip is finished (migration v3: `purchase_event` with gtin/label, quantity, date, store). Start rule-based and on-device (private); optionally let Claude phrase the suggestions later. Consider whether the advisor and Ask Jeeves become one assistant.
- [~] M17 (part 1 done 2026-12-02: "Say several items" sheet on the shopping list using the keyboard's own dictation, so no new permissions or privacy changes; on-device parser for quantities, containers ("two boxes of"), measures ("a gallon of" → "milk (gallon)"), fillers and "to my list"; keeps "mac and cheese" and saved product names whole; matches an approved product only when exactly one contains all the spoken words; confirm step with per-item untick. TODO part 2: hold-to-talk native speech. No suitable library yet: @react-native-voice/voice is unmaintained (old architecture, RN 0.84 is new-arch only); expo-speech-recognition / react-native-nitro-speech need Expo modules. Options: add expo-modules-core, or a small native module. Needs mic + speech permissions and store label updates) **Voice list building.** Hold-to-talk: "Add milk, a dozen eggs and two boxes of Cheerios" → on-device speech-to-text (iOS Speech / Android SpeechRecognizer via a native module) → items and quantities parsed (on-device first; Claude via the Worker for harder phrasing) → matched to approved products first, otherwise added as free text, with a confirm step before adding. Needs microphone and speech-recognition permissions, plus privacy policy and store privacy-label updates if transcripts go to the Worker.
- [~] M18 (2026-12-02: sale prices flagged on list items + "N items on sale" summary at the list's store; Kroger loyalty number (Plus Card / Alt ID) saved on device in My Stores, shown large for the cashier, no barcode yet (would need an SVG/barcode library and a check of Kroger's card-display terms); digital coupons: Kroger's public API appears to have no coupon endpoint (third-party API listings show products, locations, cart, identity only; confirm on developer.kroger.com), so a link to Kroger's coupons page instead. TODO: "what's on sale" browse view; verify the coupons URL on a device) **Store deals and loyalty.**
  - *Sale items:* show items on sale at the user's store, and flag approved products and list items that are on sale. **Available now** from the Kroger product API: per-store `price.promo` (live test 2026-11-15: Cheerios $3.99, promo $3.79 at Kroger On the Rhine). A "what's on sale" browse view needs a search strategy (e.g. the user's approved products and categories), since the public API has no "all sale items" endpoint.
  - *Digital coupons / weekly ad:* **verify first.** Not in Kroger's public API as far as we know (may need partner access, or a link-out to the retailer's coupon page). Don't promise in marketing until confirmed per retailer.
  - *Frequent buyer numbers in the profile:* store one loyalty number per retailer, on the device only. For Kroger this is the **Alt ID** (usually a phone number) or the Plus Card number. Show it at checkout as a scannable barcode or for the cashier to key in. Check each retailer's terms on displaying card barcodes. If a Kroger account is connected (OAuth, Phase 2), check what the identity/profile scopes expose before asking the user to type it.
- [~] M19 (M19a profile 7a39bae; M19b label check done; scan-to-list warnings + privacy policy done 2026-12-01; TODO: store privacy labels and regulatory review at release, see M19 release notes below) **My Medicines and interaction checks (owner, 2026-12-01).** Users add their medicines to their profile (like allergens). When they scan a barcode or label, or search a product, the app flags **possible interactions** with their medicines, always with the source and a disclaimer. Example: someone on a prescription scans Robitussin DM, and the app shows any warning on the Robitussin DM label that applies to a medicine they listed.
  - **M19 release notes (2026-12-01).**
    - *Scan-to-list:* drug barcodes (UPC starting with 3) are checked against the FDA label only when the user has medicines; label warnings or a shared active ingredient → "warn" card; no label found → "add with note", never shown as checked; disclaimer shown whenever medicines were involved.
    - *Privacy policy:* website privacy.html + Worker /privacy updated (medicines on device only; names → NLM RxNav; drug barcodes → openFDA; recall list downloaded; weekly saved-product rechecks; **Kroger catalog fallback, which was already live but missing from the policy**). Upload privacy.html + deploy the Worker when 2.0 ships (the Kroger line can go live sooner).
    - *Store privacy labels (verify against current Apple/Google definitions at submission):* Apple: medicine names sent to NLM in real time only to answer the request and not kept by us likely isn't "collected" under Apple's definition, but if in doubt declare Health & Fitness → Health, not linked to identity, not used for tracking, App Functionality. Google Play Data safety: data sent off the device counts as collected; declare Health info (medicine names) collected, optional, processed ephemerally, App functionality; consider whether the user-initiated-transfer exemption covers "shared".
    - *Regulatory review before launch:* the feature quotes FDA label text and the user's own list, gives no dosing or treatment advice, and always shows the disclaimer. Whether consumer-facing medicine checking falls under FDA software-as-a-medical-device rules (CDS guidance, general wellness policy), and app-store medical-app rules, should be confirmed with a regulatory attorney before 2.0 ships. Not legal advice; open item for the owner.
  - **Recognising medicines:** NLM RxNorm / RxNav naming APIs (free, still running) normalise what users type, including misspellings and brand names, to ingredients and drug classes (RxClass). "Solotal": confirm the intended drug through the name match rather than guessing.
  - **Recognising the product:** U.S. drug barcodes usually encode the NDC (UPC number system 3) → openFDA NDC directory → active ingredients. Label photos: OCR of the *Drug Facts* panel. Foods and supplements: check a short, sourced list of well-documented food/supplement-drug interactions (e.g. grapefruit, St. John's wort, vitamin K with warfarin) before anything broader.
  - **Interaction data, decision needed:**
    - *Free, label-based (recommended start):* match the user's medicines (ingredients and classes) against the scanned product's FDA label sections (openFDA drug labels: *Do not use*, *Ask a doctor or pharmacist before use if you are taking*, *Drug interactions*) and against the user's own medicines' labels. Show the label's words verbatim with a link. Accurate to the label, but only finds what labels say.
    - *Licensed database (later, if revenue supports):* DrugBank, First Databank, Medi-Span or Lexicomp, which are structured and comprehensive but cost money and need a contract. (NLM's free interaction API was **discontinued January 2, 2024**; its underlying sources included the ONC high-priority DDI list, CredibleMeds, and DrugBank.)
  - **Wording:** "Possible interaction" with the label quote and source; never "safe to take together". When nothing is found: "No interaction found in the labels we checked. That isn't a guarantee; ask your pharmacist." Always a disclaimer plus a "talk to your pharmacist or doctor" prompt.
  - **Regulation:** FDA lists patient-facing interaction-information software based on labeling or literature among functions where it intends **enforcement discretion**, provided users can see the basis for each alert; FDA guidance has been revised over time, so confirm with a regulatory adviser before launch. App Store guideline 1.4.1 (medical apps) also applies: disclose data sources and methodology.
  - **Privacy:** the medicine list is health data; keep it **on the device only**. Lookups send only drug identifiers (RxCUI / NDC), never the list together with anything identifying. Update the privacy policy and store privacy labels.
  - **Plan fit:** a strong Plus (subscription) feature; the "warnings first" rule applies to it too (sale items and suggestions show interaction flags).
- **Warnings first, across every shopping feature (owner, 2026-11-25).** AllergyBuster warns users about products that may contain their allergens or harmful chemicals. Any product the app *puts in front of the user* (sale items, coupons, advisor restock suggestions, scan-to-list, voice-added items, store substitutions, alternatives) runs through the same checks as a scan:
  - **Allergens** from the user's profile (contains / may contain) and **hazard alerts** with their source (M8: e.g. Prop 65, IARC, EU cosmetic bans, PFAS lists), shown on the item itself, not only on its detail page.
  - Products the user marked **Avoid**, or that **contain their allergens**, are never *promoted* (no "on sale for you" or restock suggestion). If they appear (e.g. in a store's sale list), the warning is shown with them.
  - **Insufficient information** is shown as such, never as clean.
  - Deals, coupons and affiliate or retailer relationships never change warnings, hazard findings, or which products appear to meet the user's preferences.
- Suggested order: M12 → M14 → M16 (starts collecting purchase history early) → M17 → M15 + M13 + M18 (with the retailer integrations).
- Privacy principle: lists, purchase history and voice audio stay on the device. Only a transcript is sent if Claude parsing is used, and that is disclosed.

### Rebrand to YourHealthIQ (decided 2026-12-03)
- Name **YourHealthIQ**, domain **yourhealthiq.health**. In place: same bundle ID com.allergybusterapp, store listings, IAP SKUs, Worker URL.
- [x] App (2026-12-03): home-screen name (iOS CFBundleDisplayName, Android app_name, app.json displayName), permission prompts, all user-visible text, OFF User-Agent, `src/constants/brand.ts` (APP_NAME, WEBSITE_URL). Module name `AllergyBusterApp` and code identifiers unchanged (renaming them would break native registration).
- [x] 2026-12-03: merged ci/xcode-27 (Codemagic `xcode: latest`; pin the exact version after the first passing build); bumped to **2.0.0, iOS build 43 / Android versionCode 43**; onboarding version 3 with 2.0 "What's new" slides (rename, recalls, stores/Kroger cart, Medicine Check, advisor/voice).
- [x] 2026-12-06: full 2.0 Worker deployed (version b3a206a9, no split privacy): YourHealthIQ /privacy, Jeeves 2.0 prompt, site forms → info@yourhealthiq.health.
- [x] 2026-12-06 owner: "everything updated to 2.0": Worker /privacy (YourHealthIQ 2.0), Jeeves prompt (2.0 features), Kroger sign-in pages, OFF User-Agent, website forms → info@yourhealthiq.health (escaped HTML); app privacy/terms links → yourhealthiq.health, support email info@yourhealthiq.health; build 47. Website yourhealthiq.health built (YourHealthIQWeb/). Remaining: store listings, privacy labels, subscriptions in ASC/Play, Coming soon → store links, Jeeves rename decision, SendGrid domain auth for yourhealthiq.health.
- [ ] Launch checklist (do at 2.0 release, not before; Worker deploys before then reach 1.3 users): Worker Jeeves system prompt + daily-tip wording + /privacy page brand and links; website on yourhealthiq.health (new site, privacy/terms URLs in App Store Connect and Play Console); store listing name/subtitle/screenshots; support email (keep info@allergybusted.com until a yourhealthiq.health mailbox exists); app icon and splash/mascot artwork (owner); redirect allergybusted.com → yourhealthiq.health.
- [ ] Owner questions: are the Home screen testimonials real user quotes (several name AllergyBuster; left unchanged)? "Jeeves"/"Ask Jeeves" resembles the Ask Jeeves (Ask.com) trademark: rename the assistant (e.g. after the Shopping Advisor name) before launch?

### Phase 2 — Kroger
- [x] 2.1 Kroger Developer Portal registration, **Production** credentials (secrets on the Worker). Redirect URI: `https://allergybuster-tips.allergybuster-tips.workers.dev/kroger/callback`
- [~] 2.2 Worker (`worker/src/kroger.ts`): /kroger/prices deployed 2026-12-03 (version 933d8a95, split privacy); account endpoints deployed d2e97ee4. **done and deployed (tested against Production 2026-11-15)**: app token (cached in KV), `GET /kroger/locations` (filters internal spoke/warehouse nodes), `GET /kroger/products` by UPC (scanned UPC-A / EAN-13 / UPC-E all match; Kroger IDs = 13-digit UPC without check digit) or term, with store price/promo/stock/aisle. **Remaining:** auth-code + PKCE flow, `/kroger/callback`, refresh-token storage, `/kroger/cart/add`
- [x] 2.3 (done 2026-12-02 as My Stores, ZIP search; device-location prefill not done) App: **store picker**: user chooses their Kroger store near them, by ZIP code (backed by the live `GET /kroger/locations?zip=`; optionally pre-fill ZIP from device location, already used for restaurant search). Save the chosen `locationId` locally; prices, stock and aisle in lists depend on it. Allow changing store anytime. Store choice must work *without* connecting a Kroger account (browse prices/availability first, connect only to send to cart).
  - Fixed 2026-12-02: over-fetch is now at least 20 (45202, limit=3 → 3 real stores). Note (2026-11-21): `/kroger/locations` over-fetches 3× the limit to filter internal fulfilment nodes; with small limits in dense areas (45202, limit=2 → 1 store) that isn't enough. Over-fetch at least 20 before building the store picker.
- [~] 2.3a (built 2026-12-03, **not deployed / not tested with a real Kroger login yet**: Worker `worker/src/krogerAccount.ts`: POST /kroger/account/start → 256-bit device key + Kroger authorize URL (scopes cart.basic:write profile.compact, single-use state, 10 min); GET /kroger/callback exchanges the code and stores tokens in KV encrypted with AES-GCM (key = HKDF(client secret, device key)), under a hash of the device key, 180-day TTL; GET /kroger/account status; POST /kroger/account/disconnect. App: "Kroger account" card in My Stores opens Kroger sign-in in the browser; status refreshes on return; a reset guard keeps the user on My Stores instead of jumping to Home. No deep link (would need iOS/Android URL scheme changes); the callback page says to go back to the app. Privacy text added (2.0 version). Endpoints tested via remote dev: start, reuse key, status, disconnect, cancelled sign-in, single-use state, Kroger authorize page loads) App: connect Kroger account (in-app browser → `/kroger/callback` → deep link back to app)
- [ ] 2.4 UPC match list items → show match / no match / price & availability at selected store
- [~] 2.5 (built 2026-12-03; account endpoints deployed d2e97ee4; cart endpoint deployed 2026-12-03 (aad8ea19, split privacy); not tested with a real Kroger login: Worker POST /kroger/cart/add (X-Device-Key, items as 13-digit Kroger IDs, PICKUP/DELIVERY) → Kroger PUT /cart/add with the shopper's refreshed token; app "Send to Kroger cart" on lists with a Kroger store: review sheet with Pickup/Delivery (default from the list), items with warnings (recall, Avoid, Needs review, ingredients changed) start unticked, not-found and free-text items listed as not sent, out-of-stock flagged, estimated total, substitution notice, then "Open Kroger cart" to check out with Kroger) "Send to Kroger Cart" with review screen; substitution warning ("Kroger may substitute items that aren't on your approved list")
- [ ] 2.6 Disconnect account + token revocation; privacy policy update

### Phase 3 — Multi-retailer + alternatives
- [ ] 3.1 Walmart (affiliate/product data first, outbound handoff), then Target/Amazon links per program terms
- [ ] 3.2 Alternative suggestions: same category, analysed fresh, **never inherit approval**
- [ ] 3.3 Ask Jeeves tools: query pantry, preferences and retailer search ("unscented detergent available at Kroger")

### Phase 4 — Shopping intelligence
- [ ] 4.1 Shopping history, recurring lists, price alerts
- [ ] 4.2 Recall notifications (FDA/USDA recall feeds matched to pantry GTINs). High value, relatively cheap; consider pulling it into Phase 2
- [ ] 4.3 Cross-retailer list cost comparison (decide here)
- [ ] 4.4 Verified PFAS/packaging data, manufacturer monitoring

---

## 5. Preserving 1.x (regression guardrails)

- Allergy Check logic (`allergenParser`, `ocrAllergenExtractor`, keyword maps) is reused as-is and is always the first section. Add a fixture test suite of real products before touching it.
- Lifetime unlock buyers keep everything they have now, plus Phase 1 features (grandfather them).
- Restaurant/chain/establishment features keep working; only the tab entry point moves.
- Ship Phase 0 as a 1.x release so the risky plumbing (SQLite, worker lookup) is proven before the UI changes.

---

## 6. Monetisation changes (subscription approved 2026-11-15)

The current hard gate (5 scans → whole app locked) works against a retention feature. Plan:

- **Free:** scanning limited (e.g. 5/month instead of 5 lifetime), unlimited viewing of My Products and lists you've already built, allergy profile.
- **Lifetime unlock ($7.99, existing):** unlimited scans, full analysis, unlimited pantry/lists. Grandfathered.
- **Plus subscription (new, later):** retailer integrations, recall/recheck monitoring, family profiles + sync, price alerts. These have recurring server/API cost, which a one-time $7.99 can't fund.
- Affiliate revenue as a bonus where programs allow it; keep it out of analysis logic.

---

## 7. Compliance & risk checklist

- **Data licensing:** OFF/OBF/OPF data is ODbL. Show attribution in the app; if the worker cache becomes a published/derived database, share-alike applies. Check Edamam terms for caching.
- **Health claims:** App Store and Play review health-related apps closely. Keep explanations educational, cite sources, no diagnoses, and keep the evidence-status wording consistent.
- **Kroger terms:** cart-add ≠ order; no checkout in-app; display requirements and rate limits per their ToS; cart API access is not an affiliate arrangement.
- **Privacy:** allergy profile and preferences are health-adjacent data and stay on-device. Retailer tokens are server-side, encrypted, deletable. Update privacy policy + App Store privacy labels.
- **Evidence upkeep:** evidence is API/dataset-driven, so the ongoing work is keeping ingest jobs healthy (alert on failed cron runs, stale `last_ingested_at`), clearing the unresolved-ingredient queue, and curating household products.
- **Hazard wording:** "toxic"/"harmful" alerts always name the classifying source and the classification, and never claim this product will cause harm. That keeps the strong flags while staying within App Store health-content rules and limiting liability.
- **Name-matching errors:** a wrong ingredient→CAS match is the main way to create a false alarm. Only alert on high-confidence matches (exact synonym or CAS on the label). Show lower-confidence matches as "Possible match: tap to review".

---

## 8. Decisions log

| # | Question | Decision (2026-11-15) |
|---|---|---|
| 1 | Category launch | Tiered: food full, personal care, household beta |
| 2 | Subscription | Yes: Plus tier for retailer, monitoring, family features |
| 3 | Release order | Phase 0 ships as 1.2, Phase 1 as 2.0 |
| 4 | Evidence source | API/dataset-based (§2.4). Flag toxic/harmful ingredients with sourced severity tiers |
| 5 | Phase 1 release split (2026-11-19) | **1.3** = shopping core (M1 data layer, M2 preferences, M3 analysis, M4 Product Insights, M5 My Products + Lists, M6 navigation, M7 paywall/disclaimer/onboarding). **2.0** = hazard intelligence (M8 hazard pipeline, M9 household ingredients, M10 grounded explanations) |
| 6 | Free tier | Keep **5 lifetime scans**. After that only scanning is locked; My Products, lists and profile stay usable |
| 7 | Tabs | Home · Scan (barcode / photo / search) · My Products · List · Ask Jeeves. Restaurants move onto Home |
| 8 | Household ingredient data | **Automate via API as much as possible** (supersedes manual curation): Open Products Facts via `/lookup`, then ingredient lists OCR'd from the user's own label photo saved as that product's snapshot; optional later: contribute back to Open Products Facts. Manual entry only as last resort |
| 9 | Brand (2026-11-24) | **Rebrand in place at 2.0**: same App Store / Play listings, bundle ID `com.allergybusterapp`, IAP products and backend; new name, icon, store listing and website. AllergyBuster is too niche (live since May 2026, <40 iOS downloads, few paying users). Existing lifetime buyers keep full access. Before choosing the name: USPTO search, App Store / Play name availability, domain |
| 10 | Name shortlist (2026-12-01, first pass) | Registry (RDAP) + App Store checks: **KnowBasket** (.com and .app free, no App Store apps), **KnowCart** (.app free; .com taken), **Verilist** (.app free), **Knowshelf** (.app free), **ClearBasket** (.app free). Ruled out: LabelWise, Ingredia, Label Lens, Unlabel (existing ingredient-scanner apps); Wholelist (Whole Foods confusion); Shopkin (Shopkins). Still needed for the chosen name: USPTO trademark search (tmsearch.uspto.gov, classes 9 and 42), Google Play search, social handles, then register the domain(s) |
| 11 | Name must include "life" (owner, 2026-12-01) | Second pass (RDAP + App Store): **KnowLife** (knowlife.app + knowlifeapp.com free, no App Store apps; recommended), **LabelLife** (labellife.app + labellifeapp.com free), LifeLabel (lifelabel.app + lifelabelapp.com free). All two-word 'life' .com domains are taken. Avoid LifeScan (diabetes-device trademark) and Pure Life (Nestlé). Next: USPTO search, Google Play search, register domains |
