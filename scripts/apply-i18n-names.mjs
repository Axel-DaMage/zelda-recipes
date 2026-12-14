#!/usr/bin/env node
/**
 * apply-i18n-names.mjs — merges localized ingredient/recipe names into
 * src/data/{botw,totk}/{ingredients,recipes}.json.
 *
 * Reads scripts/i18n-names.json — a curated translation table keyed
 * "<game>/<kind>/<id>" -> { fr, de, it, ja, pt } — sourced from:
 *   - zeldawiki.wiki Data:Translations/{BotW,TotK}/{Items,Characters}
 *     (community-maintained dumps of official game strings; pt comes from
 *     Hyrule Warriors: Age of Calamity's official pt-BR localization —
 *     BotW/TotK themselves have no Portuguese localization)
 *   - github.com/tingod/totk data/category CSVs (literal TotK game strings)
 *
 * The merge only ADDS missing language keys — existing en/es values are
 * never modified. Idempotent.
 *
 * Usage: node scripts/apply-i18n-names.mjs [--check]
 *   --check   dry-run: report coverage without writing
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const LANGS = ["fr", "de", "it", "ja", "pt"];

const table = JSON.parse(
  readFileSync(path.join(ROOT, "scripts", "i18n-names.json"), "utf8"),
);

const coverage = {};
let written = 0;

for (const game of ["botw", "totk"]) {
  for (const kind of ["ingredients", "recipes"]) {
    const file = path.join(ROOT, "src", "data", game, `${kind}.json`);
    const items = JSON.parse(readFileSync(file, "utf8"));
    const key = `${game}/${kind}`;
    coverage[key] = { total: items.length };
    let changed = false;
    for (const item of items) {
      const names = table[`${key}/${item.id}`];
      for (const l of LANGS) {
        coverage[key][l] = (coverage[key][l] ?? 0) + (item.name[l] ? 1 : 0);
        if (names?.[l] && !item.name[l]) {
          item.name[l] = names[l];
          changed = true;
        }
      }
    }
    // recount after merge
    for (const l of LANGS)
      coverage[key][l] = items.filter((i) => i.name[l]).length;
    if (changed && !CHECK) {
      writeFileSync(file, JSON.stringify(items, null, 2) + "\n");
      written++;
    }
  }
}

for (const [key, c] of Object.entries(coverage)) {
  const parts = LANGS.map((l) => `${l}:${c[l]}/${c.total}`).join("  ");
  console.log(`${key.padEnd(20)} ${parts}`);
}
console.log(CHECK ? "dry-run only" : `updated ${written} file(s)`);
