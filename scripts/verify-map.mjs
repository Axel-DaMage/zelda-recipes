#!/usr/bin/env node
/**
 * verify-map.mjs — validation for src/data/<game>/mapdata.json (issue #17).
 *
 * Checks per game:
 *   1. schema conformance (version=2, shared map bounds + map.layers
 *      {surface[,sky,depths]} imagery blocks, regions {layer, points},
 *      unmappable shape)
 *   2. every string in any ingredient's `locations` exists as a regions key
 *   3. every unmappable ingredient id exists in ingredients.json
 *   4. every region's layer exists in map.layers; every point lies within
 *      the declared world bounds and inside that layer's image
 *   5. landmark projection tests: world→pixel must land within `tolerancePx`
 *      of the visually-verified feature position on the shipped image
 *      (scripts/map-sources/landmarks.json — expectedPx was eyeballed from
 *      the map render, in the coordinate space of that landmark's `layer`
 *      image (default "surface"), so this catches broken bounds, swapped
 *      images and mis-registered layer imagery)
 *   6. every layer's referenced map image exists under public/, is WebP,
 *      and is within the size budget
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
const LAYER_IDS = new Set(["surface", "sky", "depths"]);
const MAX_IMAGE_BYTES = 2_800_000; // deliberate: q80-85 quality over size; images lazy-load per layer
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

// world→pixel uses the shared bounds with the LAYER's own image dims —
// every layer covers the same x/z extent at whatever resolution it ships.
const toPx = (map, layer, x, z) => ({
  px: ((x - map.xMin) * layer.width) / (map.xMax - map.xMin),
  py: ((z - map.zMin) * layer.height) / (map.zMax - map.zMin),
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
  if (md.version !== 2) fail("version !== 2");
  const m = md.map;
  if (
    !m ||
    typeof m.layers !== "object" ||
    m.layers === null ||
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
  if (!m.layers.surface) fail("map.layers missing mandatory 'surface' layer");
  for (const [lid, layer] of Object.entries(m.layers ?? {})) {
    if (!LAYER_IDS.has(lid)) fail(`map.layers: unknown layer id "${lid}"`);
    if (
      !layer ||
      typeof layer.image !== "string" ||
      !isNum(layer.width) ||
      !isNum(layer.height)
    ) {
      fail(`map.layers["${lid}"] malformed`);
      continue;
    }
    if (layer.width < 2000 && layer.height < 2000)
      fail(`map.layers["${lid}"] resolution too low (need ≥2000px on a side)`);
  }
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

  // ---- 4. region layer + points shape + within world bounds ----------------
  let pointCount = 0;
  for (const [region, entry] of Object.entries(md.regions)) {
    if (!entry || !LAYER_IDS.has(entry.layer)) {
      fail(`regions["${region}"].layer invalid: ${entry?.layer}`);
      continue;
    }
    if (!m.layers[entry.layer]) {
      fail(`regions["${region}"] targets missing layer "${entry.layer}"`);
      continue;
    }
    if (!Array.isArray(entry.points)) {
      fail(`regions["${region}"].points not an array`);
      continue;
    }
    const layer = m.layers[entry.layer];
    for (const [i, p] of entry.points.entries()) {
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
      const { px, py } = toPx(m, layer, p.x, p.z);
      if (px < 0 || px > layer.width || py < 0 || py > layer.height)
        fail(
          `regions["${region}"][${i}] projects outside "${entry.layer}" image`,
        );
    }
  }
  const perLayerCounts = {};
  for (const r of Object.values(md.regions))
    if (r?.layer) perLayerCounts[r.layer] = (perLayerCounts[r.layer] ?? 0) + 1;
  const perLayer = Object.entries(perLayerCounts)
    .map(([k, v]) => `${k}:${v}`)
    .join(" ");
  console.log(
    `  regions: ${Object.keys(md.regions).length} keys (${perLayer}), ` +
      `${pointCount} points`,
  );

  // ---- 5. landmark projection tests ----------------------------------------
  const seenLayers = new Set();
  for (const lm of landmarks[game] ?? []) {
    const lid = lm.layer ?? "surface";
    const layer = m.layers[lid];
    if (!layer) {
      fail(`landmark ${lm.name}: layer "${lid}" missing in map.layers`);
      continue;
    }
    seenLayers.add(lid);
    const { px, py } = toPx(m, layer, lm.x, lm.z);
    const dx = Math.abs(px - lm.expectedPx[0]);
    const dy = Math.abs(py - lm.expectedPx[1]);
    const ok = dx <= lm.tolerancePx && dy <= lm.tolerancePx;
    const line =
      `  landmark ${lm.name} [${lid}]: (${lm.x}, ${lm.z}) → px(${px.toFixed(0)},` +
      ` ${py.toFixed(0)}) expected≈(${lm.expectedPx}) ` +
      `Δ(${dx.toFixed(0)},${dy.toFixed(0)}) tol=${lm.tolerancePx}`;
    if (ok) console.log(`${line} ✓`);
    else fail(line);
  }
  const surfaceCount = (landmarks[game] ?? []).filter(
    (l) => (l.layer ?? "surface") === "surface",
  ).length;
  if (!(surfaceCount >= 3)) fail(`${game}: need ≥3 surface landmark tests`);
  // every shipped non-surface layer needs its own pixel-projection landmark
  for (const lid of Object.keys(m.layers))
    if (lid !== "surface" && !seenLayers.has(lid))
      fail(`${game}: no landmark test for layer "${lid}"`);

  // ---- 6. image exists, is webp, under budget ------------------------------
  for (const [lid, layer] of Object.entries(m.layers)) {
    if (!layer?.image) continue;
    const imgPath = SRC(`public/${layer.image}`);
    if (!existsSync(imgPath)) {
      fail(`map image missing: public/${layer.image}`);
      continue;
    }
    if (!layer.image.endsWith(".webp"))
      fail(`map image not .webp: ${layer.image}`);
    const header = readFileSync(imgPath).subarray(8, 12).toString("ascii");
    if (header !== "WEBP")
      fail(`${layer.image}: not a WebP file (magic=${header})`);
    const bytes = statSync(imgPath).size;
    if (bytes > MAX_IMAGE_BYTES)
      fail(`${layer.image}: ${(bytes / 1e6).toFixed(2)}MB > 2.8MB budget`);
    else
      console.log(
        `  image [${lid}] public/${layer.image}: ` +
          `${(bytes / 1e6).toFixed(2)}MB ✓`,
      );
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
