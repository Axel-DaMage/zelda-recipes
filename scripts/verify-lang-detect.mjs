#!/usr/bin/env node
/** Round-trip checks for browser-language detection. */
import { pickLanguage } from "../src/i18n/detect.ts";

let passed = 0;
const failures = [];
const check = (name, actual, expected) => {
  if (actual === expected) passed++;
  else failures.push(`${name}: got ${actual}, want ${expected}`);
};

check("manual saved preference wins", pickLanguage("es", ["en-US"]), "es");
check("spanish spain", pickLanguage(null, ["es-ES", "en"]), "es");
check("spanish latam regional variant", pickLanguage(null, ["es-MX"]), "es");
check("portuguese brazil", pickLanguage(null, ["pt-BR"]), "pt");
check("japanese", pickLanguage(null, ["ja-JP"]), "ja");
check("french canada", pickLanguage(null, ["fr-CA"]), "fr");
check("german", pickLanguage(null, ["de-DE"]), "de");
check("italian", pickLanguage(null, ["it-IT"]), "it");
check(
  "unsupported korean falls back english",
  pickLanguage(null, ["ko-KR"]),
  "en",
);
check("empty list falls back english", pickLanguage(null, []), "en");
check(
  "unsupported first entry skips to supported",
  pickLanguage(null, ["ko-KR", "es-ES"]),
  "es",
);
check("invalid saved value ignored", pickLanguage("xx", ["fr-FR"]), "fr");
check("uppercase regional tag normalized", pickLanguage(null, ["ES-es"]), "es");
check("english us", pickLanguage(null, ["en-US"]), "en");

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`lang detection: ${passed} checks passed`);
