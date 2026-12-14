#!/usr/bin/env node
/**
 * verify-map.mjs — validation for src/data/<game>/mapdata.json (issue #17).
 *
 * Checks per game:
 *   1. schema conformance (version/map/regions/unmappable shape)
 *   2. every string in any ingredient's `locations` exists as a regions key
 *   3. every unmappable ingredient id exists in ingredients.json
 *   4. every region point lies within the declared world bounds
 *   5. landmark projection tests: world→pixel must land within `tolerancePx`
 *      of the visually-verified feature position on the shipped image
 *      (scripts/map-sources/landmarks.json — expectedPx was eyeballed from
 *      the map render, so this catches broken bounds / swapped images)
 *   6. referenced map image exists under public/, is WebP, and is ≤ 1.5MB
 *   7. full coverage: every ingredient has locations OR an unmappable entry
 *
 * Usage: node scripts/verify-map.mjs   (exits non-zero on failure)
 */

import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = (p) => path.join(ROOT, p);
const read = (p) => JSON.parse(readFileSync(SRC(p), "utf8"));

const GAMES = ["totk", "botw"];
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const KINDS = new Set([
  "enemy-drop",
  "dragon-part",
  "roaming-critter",
  "merchant-only",
  "special",
]);

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`  FAIL ${msg}`);
};

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const toPx = (map, x, z) => ({
  px: ((x - map.xMin) * map.width) / (map.xMax - map.xMin),
  py: ((z - map.zMin) * map.height) / (map.zMax - map.zMin),
});

const landmarks = read("scripts/map-sources/landmarks.json");

for (const game of GAMES) {
  console.log(`\n== ${game} ==`);
  const ingredients = read(`src/data/${game}/ingredients.json`);
  const ids = new Set(ingredients.map((i) => i.id));

  let md;
  try {
    md = read(`src/data/${game}/mapdata.json`);
  } catch {
    fail(`src/data/${game}/mapdata.json missing or invalid JSON`);
    continue;
  }

  // ---- 1. schema -----------------------------------------------------------
  if (md.version !== 1) fail("version !== 1");
  const m = md.map;
  if (
    !m ||
    typeof m.image !== "string" ||
    !isNum(m.width) ||
    !isNum(m.height) ||
    !isNum(m.xMin) ||
    !isNum(m.xMax) ||
    !isNum(m.zMin) ||
    !isNum(m.zMax) ||
    m.yVertical !== true
  ) {
    fail("map block malformed");
    continue;
  }
  if (!(m.xMin < m.xMax) || !(m.zMin < m.zMax))
    fail("map bounds inverted (need xMin<xMax, zMin<zMax)");
  if (m.width < 2000 && m.height < 2000)
    fail("map image resolution too low (need ≥2000px on a side)");
  if (typeof md.regions !== "object" || md.regions === null)
    fail("regions missing/not object");
  if (typeof md.unmappable !== "object" || md.unmappable === null)
    fail("unmappable missing/not object");

  // ---- 2. every ingredient locations string is a regions key ---------------
  const usedLocations = new Set();
  for (const ing of ingredients)
    for (const l of ing.locations ?? []) usedLocations.add(l);
  for (const l of usedLocations)
    if (!(l in md.regions)) fail(`locations string missing in regions: "${l}"`);

  // ---- 3. unmappable ids must exist ----------------------------------------
  for (const [id, entry] of Object.entries(md.unmappable)) {
    if (!ids.has(id)) fail(`unmappable id not in ingredients.json: "${id}"`);
    if (!entry || !KINDS.has(entry.kind))
      fail(`unmappable["${id}"].kind invalid: ${entry?.kind}`);
  }

  // ---- 4. region points shape + within world bounds ------------------------
  let pointCount = 0;
  for (const [region, points] of Object.entries(md.regions)) {
    if (!Array.isArray(points)) {
      fail(`regions["${region}"] not an array`);
      continue;
    }
    for (const [i, p] of points.entries()) {
      pointCount++;
      if (
        !isNum(p.x) ||
        !isNum(p.y) ||
        !isNum(p.z) ||
        typeof p.label !== "string"
      ) {
        fail(`regions["${region}"][${i}] malformed point`);
        continue;
      }
      if (p.x < m.xMin || p.x > m.xMax || p.z < m.zMin || p.z > m.zMax)
        fail(
          `regions["${region}"][${i}] (${p.x},${p.z}) outside world bounds ` +
            `[${m.xMin}..${m.xMax}]×[${m.zMin}..${m.zMax}]`,
        );
      const { px, py } = toPx(m, p.x, p.z);
      if (px < 0 || px > m.width || py < 0 || py > m.height)
        fail(`regions["${region}"][${i}] projects outside image`);
    }
  }
  console.log(
    `  regions: ${Object.keys(md.regions).length} keys, ${pointCount} points`,
  );

  // ---- 5. landmark projection tests ----------------------------------------
  for (const lm of landmarks[game] ?? []) {
    const { px, py } = toPx(m, lm.x, lm.z);
    const dx = Math.abs(px - lm.expectedPx[0]);
    const dy = Math.abs(py - lm.expectedPx[1]);
    const ok = dx <= lm.tolerancePx && dy <= lm.tolerancePx;
    const line =
      `  landmark ${lm.name}: (${lm.x}, ${lm.z}) → px(${px.toFixed(0)},` +
      ` ${py.toFixed(0)}) expected≈(${lm.expectedPx}) ` +
      `Δ(${dx.toFixed(0)},${dy.toFixed(0)}) tol=${lm.tolerancePx}`;
    if (ok) console.log(`${line} ✓`);
    else fail(line);
  }
  if (!(landmarks[game]?.length >= 3)) fail(`${game}: need ≥3 landmark tests`);

  // ---- 6. image exists, is webp, under budget ------------------------------
  const imgPath = SRC(`public/${m.image}`);
  if (!existsSync(imgPath)) {
    fail(`map image missing: public/${m.image}`);
  } else {
    if (!m.image.endsWith(".webp")) fail(`map image not .webp: ${m.image}`);
    const header = readFileSync(imgPath).subarray(8, 12).toString("ascii");
    if (header !== "WEBP")
      fail(`${m.image}: not a WebP file (magic=${header})`);
    const bytes = statSync(imgPath).size;
    if (bytes > MAX_IMAGE_BYTES)
      fail(`${m.image}: ${(bytes / 1e6).toFixed(2)}MB > 1.5MB budget`);
    else
      console.log(`  image public/${m.image}: ${(bytes / 1e6).toFixed(2)}MB ✓`);
  }

  // ---- 7. full coverage ------------------------------------------------------
  let covered = 0;
  for (const ing of ingredients) {
    const hasLoc = Array.isArray(ing.locations) && ing.locations.length > 0;
    const hasUnmappable = ing.id in md.unmappable;
    if (hasLoc && hasUnmappable)
      fail(`${ing.id}: has locations AND unmappable entry`);
    if (!hasLoc && !hasUnmappable)
      fail(`${ing.id}: no locations, not unmappable`);
    else covered++;
  }
  console.log(`  coverage: ${covered}/${ingredients.length} ingredients`);
}

console.log(failed ? "\nverify:map FAILED" : "\nverify:map OK");
process.exit(failed ? 1 : 0);
