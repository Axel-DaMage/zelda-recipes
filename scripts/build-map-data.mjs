#!/usr/bin/env node
/**
 * build-map-data.mjs — generates src/data/<game>/mapdata.json for the
 * interactive ingredient map (issue #17).
 *
 * Output contract (fixed — the map UI consumes exactly this shape):
 *   {
 *     version: 1,
 *     map: { image, width, height, xMin, xMax, zMin, zMax, yVertical, coordNote },
 *     regions: { "<locations-string>": [ { x, y, z, label } ] },
 *     unmappable: { "<ingredient-id>": { kind } }
 *   }
 *
 * World coordinates: game units; x = east(+)/west(-), z = south(+)/north(-)
 * (north is negative, matching in-game coordinates), y = vertical height.
 * Pixel transform is linear:  px = (x - xMin) * width  / (xMax - xMin)
 *                             py = (z - zMin) * height / (zMax - zMin)
 *
 * Coordinate / imagery sources (see README attribution):
 *   TotK — surface render + object positions from lud99/totk-unexplored
 *          (romfs/map/surface-medium.png, 4500x4500, shipped as webp q80).
 *          That app renders objects at map2d = (x, -z) * 0.375 with the map
 *          quad centered on the origin, i.e. world x,z ∈ [-6000, 6000] over
 *          the full image (px = x*0.375 + 2250, py = z*0.375 + 2250).
 *          Skyview-tower coords cross-checked via vetyst/TotK-Banc-Data
 *          interactiveMapObjects.json, whose (x,y) are (-z_game, x_game).
 *   BotW — MrCheeze/botw-waypoint-map BotW-Map.png (6000x5000, gh-pages),
 *          documented transform px = x/2 + 3000, py = z/2 + 2500, i.e.
 *          x ∈ [-6000,6000], z ∈ [-5000,5000]. Downscaled to 4800x4000 webp q80.
 *          Named-location anchors from the same repo's map_locations.js
 *          (BotW data carries x,z only; anchor y values are approximate).
 *
 * Region anchors (scripts/map-sources/regions-<game>.json):
 *   Every distinct string used in any ingredient's `locations` array MUST be a
 *   key. Geographic regions get 2–4 curated points inside the region. Strings
 *   that describe mechanics / drops / quests / upstream data bugs (e.g.
 *   "Dropped by sparrows", "Unknown", "{{{location}}}") get an empty array —
 *   honest "no fixed place" rather than a misleading pin.
 *
 * Unmappable classification (ingredients with missing/empty `locations`):
 *   - "dragon-part"     — id references a dragon (dinraal|naydra|farosh|
 *                         light-dragon): roam fixed sky paths but impractical
 *                         to pin.
 *   - "enemy-drop"      — category "monster": monster parts from combat.
 *   - "roaming-critter" — category "critter" or "fish": wildlife with dynamic
 *                         spawns spread across many water/land areas.
 *   - "merchant-only"   — shop-only items (reserved; none currently qualify).
 *   - "special"         — anything else (quest/rare items, e.g. ancient-blade).
 *
 * Usage: node scripts/build-map-data.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = (p) => path.join(ROOT, p);
const read = (p) => JSON.parse(readFileSync(SRC(p), "utf8"));

const GAMES = {
  totk: {
    image: "maps/totk-surface.webp",
    width: 4500,
    height: 4500,
    xMin: -6000,
    xMax: 6000,
    zMin: -6000,
    zMax: 6000,
  },
  botw: {
    image: "maps/botw-surface.webp",
    width: 4800,
    height: 4000,
    xMin: -6000,
    xMax: 6000,
    zMin: -5000,
    zMax: 5000,
  },
};

const COORD_NOTE =
  "Game world units. x: east+/west-. z: south+/north- (north is negative, " +
  "matching in-game coordinates). y: vertical height (surface ≈ 0+, sky " +
  "islands high positive, Depths negative). Pixel mapping is linear over " +
  "[xMin,xMax]×[zMin,zMax] onto width×height.";

const DRAGON_RE = /dinraal|naydra|farosh|light-dragon/;

function classifyUnmappable(ing) {
  if (DRAGON_RE.test(ing.id)) return "dragon-part";
  if (ing.category === "monster") return "enemy-drop";
  if (ing.category === "critter" || ing.category === "fish")
    return "roaming-critter";
  return "special";
}

let failed = false;

for (const [game, map] of Object.entries(GAMES)) {
  const ingredients = read(`src/data/${game}/ingredients.json`);
  const regionAnchors = read(`scripts/map-sources/regions-${game}.json`);

  // Collect every distinct string used in ingredient locations.
  const usedLocations = new Set();
  const unmappable = {};
  for (const ing of ingredients) {
    const locs = ing.locations;
    if (Array.isArray(locs) && locs.length > 0) {
      for (const l of locs) usedLocations.add(l);
    } else {
      unmappable[ing.id] = { kind: classifyUnmappable(ing) };
    }
  }

  // Contract: every locations-string must have a regions entry (possibly []).
  const missing = [...usedLocations].filter((l) => !(l in regionAnchors));
  const extra = Object.keys(regionAnchors).filter((k) => !usedLocations.has(k));
  if (missing.length) {
    failed = true;
    console.error(`${game}: regions file missing keys: ${missing.join(", ")}`);
  }
  if (extra.length) {
    failed = true;
    console.error(`${game}: regions file has unused keys: ${extra.join(", ")}`);
  }

  // Sort regions for stable diffs.
  const regions = Object.fromEntries(
    [...usedLocations].sort().map((l) => [l, regionAnchors[l] ?? []]),
  );

  const out = {
    version: 1,
    map: { ...map, yVertical: true, coordNote: COORD_NOTE },
    regions,
    unmappable: Object.fromEntries(
      Object.keys(unmappable)
        .sort()
        .map((k) => [k, unmappable[k]]),
    ),
  };

  const dest = SRC(`src/data/${game}/mapdata.json`);
  writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
  console.log(
    `${game}: ${Object.keys(regions).length} regions, ` +
      `${Object.keys(unmappable).length} unmappable → ${path.relative(ROOT, dest)}`,
  );
}

process.exit(failed ? 1 : 0);
