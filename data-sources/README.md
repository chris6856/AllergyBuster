# Data sources for scripts/build-hazard-data.mjs

## prop65.csv (California Proposition 65 list)

OEHHA's site blocks scripted downloads, so save the list by hand:

1. Open https://oehha.ca.gov/proposition-65/proposition-65-list in a browser.
2. Download the current list as **CSV**.
3. Save it here as `data-sources/prop65.csv`.
4. Run `node scripts/build-hazard-data.mjs` and commit the updated
   `AllergyBusterApp/src/data/hazards.json`.

Refresh it every few months (OEHHA updates the list several times a year).
The EU cosmetics lists (Annex II, III, V) are downloaded automatically.
