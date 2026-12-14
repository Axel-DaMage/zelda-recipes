#!/usr/bin/env node
/**
 * build-map-data.mjs — generates src/data/<game>/mapdata.json for the
 * interactive ingredient map (issue #17).
 *
 * Output contract (fixed — the map UI consumes exactly this shape):
 *   {
 *     version: 2,
 *     map: {
 *       xMin, xMax, zMin, zMax, yVertical, coordNote,
 *       layers: { "<layer-id>": { image, width, height } }
 *     },
 *     regions: { "<locations-string>": { layer, points: [{x,y,z,label}] } },
 *     unmappable: { "<ingredient-id>": { kind } }
 *   }
 *
 * Layers: TotK ships three vertical layers that all share the SAME x/z world
 * extent — sky islands sit above the surface at matching x/z, the Depths sit
 * directly below (mirrored geography, lightroots under shrines). One linear
 * transform therefore serves every layer; only the background image differs.
 * BotW has a single "surface" layer.
 *
 * World coordinates: game units; x = east(+)/west(-), z = south(+)/north(-)
 * (north is negative, matching in-game coordinates), y = vertical height.
 * Pixel transform is linear, per layer:
 *   px = (x - xMin) * layer.width  / (xMax - xMin)
 *   py = (z - zMin) * layer.height / (zMax - zMin)
 *
 * Coordinate / imagery sources (see README attribution):
 *   TotK — surface/sky/depths renders + object positions from
 *          lud99/totk-unexplored (romfs/map/{surface,sky,depths}-medium.png,
 *          all 4500x4500; surface shipped as webp q80, sky/depths resized to
 *          3600x3600 webp q75/q65 to fit the size budget).
 *          That app renders objects at map2d = (x, -z) * 0.375 with the map
 *          quad centered on the origin, i.e. world x,z ∈ [-6000, 6000] over
 *          the full image (px = x*0.375 + 2250, py = z*0.375 + 2250).
 *          Skyview-tower coords cross-checked via vetyst/TotK-Banc-Data
 *          interactiveMapObjects.json, whose (x,y) are (-z_game, x_game).
 *          Sky/depths alignment verified against shrine↔lightroot pairs
 *          (map_data.json: e.g. Kitawak Shrine ≈ Kawatik Lightroot at
 *          x≈-1530, z≈2928 — lightroot glow dots land within ~2-20px of the
 *          projected pixel) and sky-island centroids (Starview Island,
 *          Great Sky Island) at the same projected x/z.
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
 * Region layer classification (totk only — botw regions are all "surface"):
 *   Each region gets exactly ONE layer; the UI shows a region's markers only
 *   on that layer. Rules, in order (classifyRegion below):
 *   1. Dominant keyword in the region NAME. Upstream compendium data glues
 *      region names into composite strings
 *      ("Gerudo Desert Depths Hyrule Ridge Depths",
 *       "Hyrule Caves Eldin Canyon Depths", "Hyrule Caves The Depths",
 *       "Hyrule Caves Hyrule Sky Islands") — the keyword decides the layer:
 *      "Depths" (and the upstream typo "Deapths") → depths; sky vocabulary
 *      ("sky", "Rising Island Chain", "Thunderhead Isles", "Water Temple")
 *      → sky. Depths wins if both appear (none currently do).
 *      "Skyview" (surface towers) is stripped first so e.g.
 *      "Hyrule Field Skyview Tower" stays surface. "Eventide Island" is a
 *      SEA island, not sky — no sky keyword, stays surface.
 *   2. Keyword-free names are inferred from their points' labels/altitude:
 *      a point labelled "(Depths)" or with y < -50 counts depths; "(sky)"
 *      or y > 850 counts sky. This catches "Hebra Dark Skeleton",
 *      "Hylia Canyon Mine Faloraa Canyon Mine Daphmes Canyon Mine",
 *      and "Any Bargainer Statues" (mostly Depths statues) → depths.
 *   3. Everything else → "surface": caves ("Hyrule Caves" on its own),
 *      generic names, and empty anchor lists (they carry no points anyway).
 *   Known edge case: composite regions can contain off-layer points (e.g.
 *   "Hyrule Caves Eldin Canyon Depths" keeps its surface cave anchor on the
 *   depths layer). Accepted: the dominant keyword is the contract, and the
 *   x/z projection is identical on every layer.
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

const LAYER_IDS = ["surface", "sky", "depths"];

const GAMES = {
  totk: {
    xMin: -6000,
    xMax: 6000,
    zMin: -6000,
    zMax: 6000,
    layers: {
      surface: {
        image: "maps/totk-surface.webp",
        width: 4500,
        height: 4500,
      },
      sky: { image: "maps/totk-sky.webp", width: 4500, height: 4500 },
      depths: {
        image: "maps/totk-depths.webp",
        width: 4500,
        height: 4500,
      },
    },
  },
  botw: {
    xMin: -6000,
    xMax: 6000,
    zMin: -5000,
    zMax: 5000,
    layers: {
      surface: {
        image: "maps/botw-surface.webp",
        width: 4800,
        height: 4000,
      },
    },
  },
};

const COORD_NOTE =
  "Game world units. x: east+/west-. z: south+/north- (north is negative, " +
  "matching in-game coordinates). y: vertical height (surface ≈ 0+, sky " +
  "islands high positive, Depths negative). Pixel mapping is linear over " +
  "[xMin,xMax]×[zMin,zMax] onto width×height.";

const DRAGON_RE = /dinraal|naydra|farosh|light-dragon/;

// --- region → layer classification (see header docs) -------------------------
// "Deapths" covers the upstream typo "Eldin Canyon Deapths".
const DEPTHS_NAME_RE = /depths|deapths/i;
const SKY_NAME_RE = /sky|rising island chain|thunderhead isles|water temple/i;
const DEPTHS_Y = -50; // Depths y values observed: -277 … -835; surface ≥ ~0
const SKY_Y = 850; // sky islands ~1000-2800; highest surface point ~800

function classifyRegion(name, points) {
  if (DEPTHS_NAME_RE.test(name)) return "depths";
  // Strip "Skyview" so surface towers ("Hyrule Field Skyview Tower")
  // don't trip the sky keyword.
  if (SKY_NAME_RE.test(name.replace(/skyview/gi, ""))) return "sky";
  let depths = 0;
  let sky = 0;
  for (const p of points) {
    if (/\(depths\)/i.test(p.label) || p.y < DEPTHS_Y) depths++;
    else if (/\(sky\)/i.test(p.label) || p.y > SKY_Y) sky++;
  }
  if (depths >= sky && depths > 0) return "depths";
  if (sky > depths) return "sky";
  return "surface";
}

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

  // Sort regions for stable diffs; attach the classified layer.
  const layerCounts = { surface: 0, sky: 0, depths: 0 };
  const regions = Object.fromEntries(
    [...usedLocations].sort().map((l) => {
      // flag hidden/interior spots (wells, caves, grottos, fountains) —
      // rendered with a "secret" tag in the popup
      const points = (regionAnchors[l] ?? []).map((p) =>
        /\b(well|cave|grotto|fountain|tunnel)\b/i.test(p.label ?? "")
          ? { ...p, secret: true }
          : p,
      );
      const layer = classifyRegion(l, points);
      // Sanity: a region may never reference a layer the game lacks.
      const safeLayer = map.layers[layer] ? layer : "surface";
      layerCounts[safeLayer]++;
      return [l, { layer: safeLayer, points }];
    }),
  );

  const out = {
    version: 2,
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
    `${game}: ${Object.keys(regions).length} regions ` +
      `(${LAYER_IDS.map((l) => `${l}:${layerCounts[l]}`).join(" ")}), ` +
      `${Object.keys(unmappable).length} unmappable → ${path.relative(ROOT, dest)}`,
  );
}

process.exit(failed ? 1 : 0);
