#!/usr/bin/env node
/**
 * verify-i18n.mjs — i18n sanity checks:
 *   1. every key present in en.json exists in every other locale file
 *      (and vice versa — no stray keys)
 *   2. name-localization coverage per dataset per language
 *
 * Usage: node scripts/verify-i18n.mjs   (exits non-zero on missing keys)
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["en", "es", "fr", "de", "ja", "pt", "it"];
const NAME_LANGS = ["fr", "de", "it", "ja", "pt"];

const read = (p) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));

const flatten = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === "object"
      ? flatten(v, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );

// ---- 1. locale key parity --------------------------------------------------
const enKeys = new Set(flatten(read("src/i18n/locales/en.json")));
let failed = false;
for (const lang of LOCALES) {
  const keys = new Set(flatten(read(`src/i18n/locales/${lang}.json`)));
  const missing = [...enKeys].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !enKeys.has(k));
  if (missing.length || extra.length) {
    failed = true;
    console.log(
      `${lang}: MISSING ${missing.length} [${missing.join(", ")}]` +
        `  EXTRA ${extra.length} [${extra.join(", ")}]`,
    );
  } else {
    console.log(`${lang}: ${keys.size}/${enKeys.size} keys ✓`);
  }
}

// ---- 2. name localization coverage -----------------------------------------
for (const game of ["botw", "totk"]) {
  for (const kind of ["ingredients", "recipes"]) {
    const items = read(`src/data/${game}/${kind}.json`);
    const parts = NAME_LANGS.map(
      (l) => `${l}:${items.filter((i) => i.name[l]).length}/${items.length}`,
    ).join("  ");
    console.log(`${game}/${kind}`.padEnd(22) + parts);
  }
}

process.exit(failed ? 1 : 0);
