#!/usr/bin/env node
/**
 * Builds AllergyBusterApp/src/data/hazards.json (2.0 M8) from official lists:
 *
 *   - EU Cosmetics Regulation (EC) 1223/2009, Annex II (prohibited) and
 *     Annex III (restricted), downloaded from the European Commission's
 *     CosIng API.
 *   - California Proposition 65 list (OEHHA). OEHHA blocks scripted
 *     downloads, so save the CSV from
 *     https://oehha.ca.gov/proposition-65/proposition-65-list
 *     to data-sources/prop65.csv first (optional; skipped if missing).
 *
 *   node scripts/build-hazard-data.mjs
 *
 * Output entries carry their source, reference and date. The app matches
 * them to ingredient lists by exact normalised name or CAS number only.
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'AllergyBusterApp', 'src', 'data', 'hazards.json');
const PROP65_FILE = join(ROOT, 'data-sources', 'prop65.csv');
const UA = 'AllergyBuster data build (+https://allergybusted.com)';
const COSING = annex => `https://api.tech.ec.europa.eu/cosing20/1.0/api/annexes/${annex}/export-csv`;
const COSING_INFO = 'https://single-market-economy.ec.europa.eu/sectors/cosmetics/cosmetic-ingredient-database_en';
const PROP65_INFO = 'https://oehha.ca.gov/proposition-65/proposition-65-list';

// ── CSV (quoted fields, embedded newlines) ───────────────────────────────────
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// ── Normalisation (must match the app: src/analysis/hazards.ts) ─────────────
export function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\(inn\)|\(innm\)|\(usan\)/g, '')
    .replace(/[‐-―]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:*-]+|[\s,.;:*]+$/g, '')
    .trim();
}
const CAS_RE = /\b\d{2,7}-\d{2}-\d\b/g;
const casList = s => [...new Set(String(s || '').match(CAS_RE) || [])];
/**
 * Official chemical names are matched only as whole names: commas inside
 * them are part of the name ("Aloe vera, non-decolorized whole leaf
 * extract", "Silica, crystalline"). Splitting them would make "aloe vera"
 * or "silica" alone match and cause false alarms.
 */
const wholeNames = (...cells) => {
  const out = new Set();
  for (const cell of cells) {
    for (const part of String(cell || '').split(/[\n;]/)) {
      const n = normName(part);
      if (n.length >= 4 && n.length <= 140 && n !== '-' && !/exception|annex|entry \d/.test(n)) {
        out.add(n);
      }
    }
  }
  return [...out];
};

/** Columns that really are comma-separated lists of ingredient names. */
const nameList = (...cells) => {
  const out = new Set();
  for (const cell of cells) {
    // Split on newlines, semicolons and commas, but not on commas between
    // digits ("1,4-dihydroxybenzene") or inside parentheses.
    for (const part of String(cell || '').split(/[\n;]|(?<!\d),(?![^()]*\))|,(?!\d)(?![^()]*\))/)) {
      const n = normName(part);
      // Very short, generic or explanatory fragments would cause false matches.
      if (
        n.length >= 4 &&
        n.length <= 90 &&
        n !== '-' &&
        !/^(and|or|its salts|salts|esters)$/.test(n) &&
        !/exception|annex|entry \d/.test(n)
      ) {
        out.add(n);
      }
    }
  }
  return [...out];
};
const clip = (s, n = 220) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const isoDate = d => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(d || '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};

function tableFrom(rows, firstHeader) {
  const h = rows.findIndex(r => r[0] === firstHeader);
  if (h < 0) {
    throw new Error(`Header "${firstHeader}" not found`);
  }
  const header = rows[h];
  const col = name => header.findIndex(x => x.toLowerCase().startsWith(name.toLowerCase()));
  return {header, col, data: rows.slice(h + 1).filter(r => r[0] && r[0].trim())};
}

function lastUpdate(rows) {
  for (const r of rows.slice(0, 4)) {
    for (const c of r) {
      const m = /Last update:\s*(\d{2}\/\d{2}\/\d{4})/.exec(c);
      if (m) {
        return isoDate(m[1]);
      }
    }
  }
  return undefined;
}

async function download(url) {
  const res = await fetch(url, {headers: {'User-Agent': UA}});
  if (!res.ok) {
    throw new Error(`${url}: ${res.status}`);
  }
  return res.text();
}

// ── EU Annex II: prohibited in cosmetics ─────────────────────────────────────
function annexII(rows) {
  const {col, data} = tableFrom(rows, 'Reference Number');
  const [cName, cCas, cIupac, cIngr, cCmr] = [col('Chemical name'), col('CAS Number'), col('Chemical/IUPAC'), col('Identified INGREDIENTS'), col('CMR')];
  return data.map(r => {
    const cmr = (r[cCmr] || '').replace(/\(\)/g, '').trim();
    return {
      source: 'eu_annex_ii',
      ref: r[0].trim(),
      title: clip(r[cName].replace(/\s*\(INN\)/i, ''), 120),
      names: [...new Set([...wholeNames(r[cName], r[cIupac]), ...nameList(r[cIngr])])],
      cas: casList(r[cCas]),
      level: cmr ? 'alert' : 'caution',
      cmr: cmr || undefined,
    };
  });
}

// ── EU Annex III: restricted in cosmetics ────────────────────────────────────
function annexIII(rows, source = 'eu_annex_iii') {
  const {col, data} = tableFrom(rows, 'Reference Number');
  const [cName, cInci, cCas, cTypes, cMax, cOther, cWarn, cIngr] = [
    col('Chemical name'), col('Name of Common'), col('CAS Number'), col('Product Type'),
    col('Maximum concentration'), col('Other'), col('Wording of conditions'), col('Identified INGREDIENTS'),
  ];
  return data.map(r => ({
    source,
    ref: r[0].trim(),
    title: clip(r[cInci] && r[cInci] !== '-' ? r[cInci] : r[cName], 120),
    names: [...new Set([...wholeNames(r[cName], r[cInci]), ...nameList(r[cIngr])])],
    cas: casList(r[cCas]),
    level: 'info',
    limits: clip([r[cTypes], r[cMax] && `max ${r[cMax]}`, r[cOther]].filter(x => x && x.trim() && x.trim() !== '-').join('; ')),
    warning: clip(r[cWarn]) || undefined,
  }));
}

// ── California Prop 65 (optional local file) ────────────────────────────────
// Columns vary between OEHHA releases; match headers by name.
export function prop65(rows) {
  const h = rows.findIndex(r => r.some(c => /^chemical/i.test(c.trim())) && r.some(c => /toxicity/i.test(c)));
  if (h < 0) {
    throw new Error('Prop 65 CSV: header row with "Chemical" and "Type of Toxicity" not found');
  }
  const header = rows[h].map(c => c.trim());
  const col = re => header.findIndex(x => re.test(x));
  const [cName, cTox, cCas, cDate] = [col(/^chemical/i), col(/toxicity/i), col(/cas/i), col(/date/i)];
  return rows.slice(h + 1).filter(r => r[cName] && r[cName].trim()).map(r => {
    const name = r[cName].trim();
    // Qualifiers like "(airborne, unbound particles of respirable size)" limit
    // the listing to a form; such matches are cautions, shown with the text.
    const qualifier = /\(([^)]*(airborne|respirable|gas|vapou?r|inhal|fibers|fibres|smoke|emissions|exhaust|when|unbound|particles)[^)]*)\)/i.exec(name)?.[1];
    return {
      source: 'prop65',
      title: clip(name, 140),
      names: wholeNames(name.replace(/\([^)]*\)/g, '').trim(), name),
      cas: casList(r[cCas]),
      level: qualifier ? 'caution' : 'alert',
      toxicity: clip(r[cTox], 80),
      qualifier: qualifier ? clip(qualifier, 120) : undefined,
      listed: r[cDate] ? clip(r[cDate], 20) : undefined,
    };
  });
}

/** The list's publication date ("31-Jul-26" near the top) as YYYY-MM-DD. */
export function prop65Version(rows) {
  const months = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
  for (const r of rows.slice(0, 15)) {
    for (const c of r) {
      const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/.exec(c.trim());
      if (m && months[m[2].toLowerCase()]) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        return `${y}-${String(months[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      }
    }
  }
  return undefined;
}

async function main() {
  const sources = [];
  const entries = [];

  const ii = parseCsv(await download(COSING('II')));
  const iii = parseCsv(await download(COSING('III')));
  const v = parseCsv(await download(COSING('V')));
  entries.push(...annexII(ii), ...annexIII(iii), ...annexIII(v, 'eu_annex_v'));
  sources.push(
    {id: 'eu_annex_ii', name: 'EU Cosmetics Regulation (EC) 1223/2009, Annex II (prohibited substances)', url: COSING_INFO, updated: lastUpdate(ii), license: '© European Union; reuse with acknowledgement (Commission Decision 2011/833/EU)'},
    {id: 'eu_annex_iii', name: 'EU Cosmetics Regulation (EC) 1223/2009, Annex III (restricted substances)', url: COSING_INFO, updated: lastUpdate(iii), license: '© European Union; reuse with acknowledgement (Commission Decision 2011/833/EU)'},
    {id: 'eu_annex_v', name: 'EU Cosmetics Regulation (EC) 1223/2009, Annex V (allowed preservatives, with limits)', url: COSING_INFO, updated: lastUpdate(v), license: '© European Union; reuse with acknowledgement (Commission Decision 2011/833/EU)'},
  );

  if (existsSync(PROP65_FILE)) {
    const rows = parseCsv(readFileSync(PROP65_FILE, 'utf8').replace(/^﻿/, ''));
    const p = prop65(rows);
    entries.push(...p);
    sources.push({id: 'prop65', name: 'California Proposition 65 list (OEHHA)', url: PROP65_INFO, updated: prop65Version(rows), license: 'Public State of California government list'});
  } else {
    console.warn(`Prop 65 skipped: save the CSV from ${PROP65_INFO} to data-sources/prop65.csv`);
  }

  // Drop entries that can never match (no usable names and no CAS).
  const usable = entries.filter(e => e.names.length || e.cas.length);
  const out = {meta: {generatedAt: new Date().toISOString().slice(0, 10), sources}, entries: usable};
  writeFileSync(OUT, JSON.stringify(out));
  const counts = usable.reduce((m, e) => ((m[e.source] = (m[e.source] || 0) + 1), m), {});
  console.log(`Wrote ${usable.length} hazard entries (${JSON.stringify(counts)}) to ${OUT} (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
