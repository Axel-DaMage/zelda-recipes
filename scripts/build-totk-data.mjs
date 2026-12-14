#!/usr/bin/env node
/**
 * build-totk-data.mjs — builds src/data/totk/{ingredients,recipes}.json
 * for Tears of the Kingdom.
 *
 * Sources (cloned/downloaded into a local cache dir):
 *   - github.com/Castersen/TOTK-Cooking-Guide  (materials.csv / recipe.csv —
 *       datamined hearts, cooking effects, potency, duration, tags, actors)
 *   - github.com/tingod/totk                   (CC-BY-SA data sheets —
 *       localized en/es names for materials and food by actor id)
 *   - github.com/MattXcz/TOTK-Recipe-Finder    (MIT — recipe book catalog:
 *       numbers, requirements incl. "any" groups, base hearts, variants)
 *   - zeldatearsofthekingdom.wiki.fextralife.com/Materials (locations table)
 *
 * Usage: node scripts/build-totk-data.mjs [--cache <dir>] [--offline]
 *   --cache   where sources are cloned/fetched (default: /tmp/totk-sources)
 *   --offline use whatever is already in the cache dir (no network)
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { get as httpsGet } from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "src", "data", "totk");

const args = process.argv.slice(2);
const OFFLINE = args.includes("--offline");
const CACHE = args.includes("--cache")
  ? args[args.indexOf("--cache") + 1]
  : "/tmp/totk-sources";

const REPOS = {
  guide: "https://github.com/Castersen/TOTK-Cooking-Guide",
  tingod: "https://github.com/tingod/totk",
  finder: "https://github.com/MattXcz/TOTK-Recipe-Finder",
};

const FEXTRA_URL =
  "https://zeldatearsofthekingdom.wiki.fextralife.com/Materials";

// ---------------------------------------------------------------- utilities

function slug(name) {
  return name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Minimal CSV parser supporting quoted fields with embedded commas/newlines. */
function parseCsv(text) {
  const rows = [];
  let field = "";
  let row = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const header = rows[0].map((h) => h.replace(/^﻿/, "").trim());
  return rows.slice(1).map((cells) => {
    const obj = {};
    header.forEach((h, i) => (obj[h] = cells[i] ?? ""));
    return obj;
  });
}

function ensureRepo(name, url) {
  const dir = path.join(CACHE, name);
  if (!existsSync(dir)) {
    if (OFFLINE) throw new Error(`missing cached repo ${dir}`);
    console.log(`cloning ${url} -> ${dir}`);
    execFileSync("git", ["clone", "--depth", "1", url, dir], {
      stdio: "inherit",
    });
  }
  return dir;
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const req = (u, redirects = 0) => {
      httpsGet(
        u,
        { headers: { "User-Agent": "Mozilla/5.0 (totk-data-builder)" } },
        (res) => {
          if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirects < 5
          ) {
            res.resume();
            return req(res.headers.location, redirects + 1);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`HTTP ${res.statusCode} for ${u}`));
          }
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve(body));
        },
      ).on("error", reject);
    };
    req(url);
  });
}

function stripHtml(s) {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// ------------------------------------------------------- schema value maps

/** materials.csv "Cooking Effect" -> EffectId (per scripts/SCHEMA.md) */
const MATERIAL_EFFECT = {
  LifeMaxUp: "hearty",
  StaminaRecover: "energizing",
  ExStaminaMaxUp: "enduring",
  AllSpeed: "hasty",
  MovingSpeed: "hasty",
  ResistCold: "spicy",
  ResistHot: "chilly",
  ResistElectric: "electro",
  ResistBurn: "fireproof",
  DefenseUp: "tough",
  DefenceUp: "tough",
  QuietnessUp: "sneaky",
  AttackUp: "mighty",
  LifeRepair: "gloomy",
  NotSlippy: "sticky",
  SlipResistance: "sticky",
  LightEmission: "bright",
  Luminous: "bright",
  MiasmaGuard: "warding",
  AttackUpHot: "scorching",
  AttackUpCold: "biting",
  AttackUpThunderstorm: "stormy",
  SwimSpeedUp: "rapid",
};

/** recipe.csv "Effect" -> EffectId */
const RECIPE_EFFECT = {
  MaxLife: "hearty",
  Guts: "enduring",
  Stamina: "energizing",
  SpeedUp: "hasty",
  ResistCold: "spicy",
  ResistHot: "chilly",
  ResistElectric: "electro",
  ResistBurn: "fireproof",
  DefenseUp: "tough",
  Silent: "sneaky",
  AttackUp: "mighty",
  ResistSlip: "sticky",
  Light: "bright",
};

/** TOTK-Recipe-Finder effect strings -> EffectId */
const FINDER_EFFECT = {
  Glow: "bright",
  "Stamina recovery": "energizing",
  "Gloom recovery": "warding", // dark-clump dishes grant gloom protection
  "Attack up": "mighty",
  "Heat resistance": "chilly",
  "Defense up": "tough",
  "Movement speed up": "hasty",
  "Stealth up": "sneaky",
  "Shock resistance": "electro",
  "Cold resistance": "spicy",
  "Slip resistance": "sticky",
};

const METHOD = {
  "Cooking Pot": "pot",
  Fire: "fire",
  Freeze: "freeze",
  "Hot Spring": "hot-spring",
};

const CRITTER_CATEGORIES = new Set(["Insect", "Frog", "Lizard", "Fairy"]);

// Region strings appended to specific ingredients' fextralife-derived
// `locations` — fextra's table under-reports these. Keys are ingredient ids;
// every value must exist in scripts/map-sources/regions-totk.json (enforced
// by scripts/build-map-data.mjs).
const LOCATION_ADDITIONS = {
  // Fairy: Banc spawn placements (vetyst/TotK-Banc-Data) show fixed fairy
  // spawns inside Hyrule caves and around surface stables (stable wells,
  // East Akkala Stable) in addition to sky islands.
  fairy: ["Hyrule Caves", "Stables"],
};
const MONSTER_CATEGORIES = new Set([
  "Enemy",
  "EnemyBlade",
  "EnemyBlunt",
  "EnemyGuts",
  "EnemyHammer",
  "EnemyWhip",
]);

const BOOST_DAIRY = new Set([
  "Bird Egg",
  "Fresh Milk",
  "Hateno Cheese",
  "Goat Butter",
]);
const BOOST_SEASONING = new Set([
  "Courser Bee Honey",
  "Hylian Rice",
  "Tabantha Wheat",
  "Cane Sugar",
  "Goron Spice",
  "Monster Extract",
  "Oil Jar",
  "Dark Clump",
  "Rock Salt",
]);

/** Dragon parts are Enemy materials in the raw data, but unlike real
 * monster parts they cannot anchor an elixir; they are duration boosters. */
function isDragonMaterial(name) {
  return (
    /(Dinraal|Naydra|Farosh|Light Dragon)/.test(name) &&
    /(Horn|Scale|Claw|Talon|Fang|Spike)$/.test(name)
  );
}

/** MaterialCategory (+name) -> IngredientCategory */
function mapCategory(row) {
  const c = row.MaterialCategory;
  const n = row.Name;
  if (isDragonMaterial(n)) return "other";
  switch (c) {
    case "Fruit":
      return "fruit";
    case "Plant":
      return "vegetable";
    case "Mushroom":
      return "mushroom";
    case "Fish":
      return "fish";
    case "Meat":
      return "meat";
    case "Ore":
      return "ore";
    case "Zonanium":
      return n.includes("Zonaite") ? "ore" : "other";
    case "Boost":
      if (BOOST_DAIRY.has(n)) return "dairy";
      if (BOOST_SEASONING.has(n)) return "seasoning";
      return "other"; // nuts, star fragment
    default:
      if (CRITTER_CATEGORIES.has(c)) return "critter";
      if (MONSTER_CATEGORIES.has(c)) return "monster";
      return "other"; // FireWoodBundle, AncientBlade, etc.
  }
}

/** Can it go in a cooking pot? Inert materials do not make real recipes,
 * but ore/wood-like inputs are cookable because they produce Rock-Hard Food. */
function isCookable(row) {
  if (row.MaterialCategory === "AncientBlade") return false;
  return true;
}

// Ids used by TOTK-Recipe-Finder that are not real TOTK materials
// (BOTW leftovers or generic placeholders inside "any" groups).
const DROP_FROM_ANYOF = new Set([
  "hearty-durian", // botw only
  "hearty-blueshell-snail", // botw only
  "gemstone",
  "monster-part",
  "wood",
]);

// Finder id -> our ingredient id, where the finder uses an alias.
const ID_ALIAS = {
  "cave-fish": "glowing-cave-fish", // no separate "Cave Fish" material in TOTK
};

// Castersen recipe name -> finder recipe name, where they differ.
const FINDER_NAME_ALIAS = {
  "fried bananas": "fried banana",
  milk: "warm milk",
};

/** Resolve authoritative requirement labels in Castersen's datamined
 * recipe.csv. These labels preserve ingredient families and alternatives
 * (for example "Porgy" means either Mighty or Armored Porgy, not both). */
function requirementsFromRecipeRow(row, ingredients, warnings) {
  const validIds = new Set(ingredients.map((i) => i.id));
  const exact = (name) => {
    const id = slug(name);
    return validIds.has(id) ? id : null;
  };
  const familyIds = (pred) => ingredients.filter(pred).map((i) => i.id);
  const inCategories = (categories) =>
    familyIds((i) => categories.includes(i.category));

  const explicitFamilies = {
    Nut: ["acorn", "chickaloo-tree-nut"],
    Porgy: ["armored-porgy", "mighty-porgy"],
    Crab: ["bright-eyed-crab", "ironshell-crab", "razorclaw-crab"],
    Carrot: ["endura-carrot", "swift-carrot"],
    Pumpkin: ["fortified-pumpkin", "sun-pumpkin"],
    Radish: ["big-hearty-radish", "hearty-radish"],
    "Pumpkin or Carrot": [
      "fortified-pumpkin",
      "sun-pumpkin",
      "endura-carrot",
      "swift-carrot",
    ],
    "Dessert Fruit": [
      "apple",
      "golden-apple",
      "wildberry",
      "palm-fruit",
      "hydromelon",
      "voltfruit",
      "mighty-bananas",
    ],
    "Tier 1 Meat": ["raw-meat", "raw-bird-drumstick"],
    "Tier 2 Meat": ["raw-prime-meat", "raw-bird-thigh"],
    "Tier 3 Meat": ["raw-gourmet-meat", "raw-whole-bird"],
  };
  const categoryLabels = {
    Meat: "meat",
    Fish: "fish",
    Seafood: "fish",
    Plant: "vegetable",
    Mushroom: "mushroom",
    Fruit: "fruit",
    Enemy: "monster",
    Ore: "ore",
  };
  const suffixFamilies = {
    Bass: (i) => i.id.endsWith("-bass") || i.id === "hyrule-bass",
    Carp: (i) => i.id.endsWith("-carp"),
    Trout: (i) => i.id.endsWith("-trout"),
  };

  const one = (label) => {
    if (label === "Invalid Recipe") return { category: "monster", qty: 1 };
    if (label === "Fish / Mushroom / Plant")
      return { anyOf: inCategories(["fish", "mushroom", "vegetable"]), qty: 1 };
    if (label === "Mushroom / Plant")
      return { anyOf: inCategories(["mushroom", "vegetable"]), qty: 1 };
    if (categoryLabels[label])
      return { category: categoryLabels[label], qty: 1 };
    if (explicitFamilies[label])
      return {
        anyOf: explicitFamilies[label].filter((id) => validIds.has(id)),
        qty: 1,
      };
    if (suffixFamilies[label]) {
      const ids = familyIds(suffixFamilies[label]);
      if (ids.length) return { anyOf: ids, qty: 1 };
    }
    if (label.includes(" / ")) {
      const parts = label.split(" / ");
      const ids = parts.map(exact).filter(Boolean);
      if (ids.length === parts.length)
        return ids.length === 1
          ? { ingredient: ids[0], qty: 1 }
          : { anyOf: ids, qty: 1 };
    }
    if (label.includes(" or ")) {
      const parts = label.split(" or ");
      const ids = parts.map(exact).filter(Boolean);
      if (ids.length === parts.length)
        return ids.length === 1
          ? { ingredient: ids[0], qty: 1 }
          : { anyOf: ids, qty: 1 };
    }
    const id = exact(label);
    if (id) return { ingredient: id, qty: 1 };
    warnings.push(`unmapped requirement label '${label}'`);
    return null;
  };

  const labels = [];
  for (let i = 1; i <= 5; i++) {
    const label = (row[`Required Ingredient ${i}`] ?? "").trim();
    if (label && label !== "-") labels.push(label);
  }

  // Copious dishes use four different types. Consolidate repeated slots
  // and mark them distinct instead of allowing four copies of one material.
  const counts = new Map();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  const reqs = [];
  for (const [label, qty] of counts) {
    const req = one(label);
    if (!req) continue;
    if (qty > 1) {
      req.qty = qty;
      req.distinct = true;
    }
    reqs.push(req);
  }
  if (row.Name === "Fruitcake") {
    for (const req of reqs.filter((req) => req.anyOf)) {
      req.distinct = true;
      req.distinctKey = "fruitcake-fruit";
    }
  }
  return reqs;
}

// ------------------------------------------------------------------- main

async function main() {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const guideDir = ensureRepo("guide", REPOS.guide);
  const tingodDir = ensureRepo("tingod", REPOS.tingod);
  const finderDir = ensureRepo("finder", REPOS.finder);

  // --- fextralife materials table -> locations ---------------------------
  const fextraCache = path.join(CACHE, "fextra-materials.html");
  let fextraHtml;
  if (OFFLINE || existsSync(fextraCache)) {
    fextraHtml = readFileSync(fextraCache, "utf8");
  } else {
    console.log(`fetching ${FEXTRA_URL}`);
    fextraHtml = await fetchText(FEXTRA_URL);
    writeFileSync(fextraCache, fextraHtml);
  }
  const locationsByName = parseFextraLocations(fextraHtml);

  // --- tingod language sheets: actor id -> {en, es} ------------------------
  const materialNames = parseTingodLang(
    path.join(tingodDir, "data/category/totk_materials.csv"),
  );
  const foodNames = parseTingodLang(
    path.join(tingodDir, "data/category/totk_food.csv"),
  );

  // --- TOTK-Recipe-Finder catalog (embedded JS arrays) ---------------------
  const finderSrc = readFileSync(path.join(finderDir, "app.js"), "utf8");
  const finderRecipes = extractJsArray(finderSrc, "recipeCatalog");

  // --- Castersen datamined CSVs --------------------------------------------
  const materials = parseCsv(
    readFileSync(path.join(guideDir, "assets/csv/materials.csv"), "utf8"),
  );
  const recipeRows = parseCsv(
    readFileSync(path.join(guideDir, "assets/csv/recipe.csv"), "utf8"),
  );

  // ============================== ingredients =============================
  const warnings = [];
  const ingredients = [];
  for (const row of materials) {
    const names = materialNames[row.ActorName];
    const en = (names?.en || row.Name).trim();
    const es = names?.es?.trim() || undefined;
    if (!names) warnings.push(`no tingod names for ${row.ActorName} (${en})`);
    const effect =
      row["Cooking Effect"] && row["Cooking Effect"] !== "-"
        ? (MATERIAL_EFFECT[row["Cooking Effect"]] ?? null)
        : null;
    const hearts = parseFloat(row["Hearts Recovered"]);
    const potency = parseFloat(row["Cooking Effect Level"]);
    const boost = parseFloat(row["Cooking Effect Time Boost Duration (Raw)"]);
    const ing = {
      id: slug(en),
      name: es && es !== en ? { en, es } : { en },
      category: mapCategory(row),
      hearts: Number.isFinite(hearts) ? hearts : 0,
      effect,
      locations: [
        ...new Set([
          ...(locationsByName.get(en.toLowerCase()) ?? []),
          ...(LOCATION_ADDITIONS[slug(en)] ?? []),
        ]),
      ],
      cookable: isCookable(row),
    };
    if (effect && Number.isFinite(potency)) ing.potency = potency;
    if (Number.isFinite(boost)) ing.duration = boost;
    if (CRITTER_CATEGORIES.has(row.MaterialCategory)) ing.critter = true;
    ingredients.push(ing);
  }

  const seenIds = new Set();
  for (const ing of ingredients) {
    if (seenIds.has(ing.id)) warnings.push(`duplicate ingredient id ${ing.id}`);
    seenIds.add(ing.id);
  }

  // ================================ recipes ===============================
  // Castersen recipe.csv is in recipe-book order: num = 1-based row index.
  const finderByName = new Map();
  for (const r of finderRecipes) {
    const key = normName(r.name);
    if (!finderByName.has(key)) finderByName.set(key, []);
    finderByName.get(key).push(r);
  }

  const recipes = [];
  const usedFinder = new Set();
  for (let i = 0; i < recipeRows.length; i++) {
    const row = recipeRows[i];
    const num = i + 1;
    const en = row.Name.trim();
    const actor = row.ActorName.trim();
    const food = foodNames[actor];
    const es = food?.es?.trim() || undefined;
    if (!food) warnings.push(`no tingod food names for ${actor} (${en})`);

    const lookupName = FINDER_NAME_ALIAS[normName(en)] ?? normName(en);
    const candidates = finderByName.get(lookupName) ?? [];
    const finder = candidates.find((f) => !usedFinder.has(f));
    if (finder) {
      usedFinder.add(finder);
      if (String(num) !== finder.number.replace(/\s*\(.*\)/, "")) {
        warnings.push(
          `num mismatch ${en}: book ${num} vs finder ${finder.number}`,
        );
      }
    } else {
      warnings.push(`no finder entry for #${num} ${en}`);
    }

    const requirements = requirementsFromRecipeRow(row, ingredients, warnings);
    // '-' means ingredient-dependent: the pot contents decide the effect.
    const csvEffect =
      row.Effect && row.Effect !== "-"
        ? (RECIPE_EFFECT[row.Effect] ?? null)
        : null;

    const recipe = {
      id: slug(en),
      num,
      name: es && es !== en ? { en, es } : { en },
      method: METHOD[row["Cooking Method"].trim()] ?? "pot",
      requirements,
      effect: csvEffect,
    };
    if (finder && Number.isFinite(finder.hearts)) recipe.hearts = finder.hearts;
    recipes.push(recipe);
  }

  // Sort by recipe-book number.
  recipes.sort(
    (a, b) => (a.num ?? 0) - (b.num ?? 0) || a.id.localeCompare(b.id),
  );

  // ---- validation ---------------------------------------------------------
  const ingredientIds = new Set(ingredients.map((i) => i.id));
  const CATEGORIES = new Set([
    "fruit",
    "vegetable",
    "mushroom",
    "meat",
    "fish",
    "seasoning",
    "monster",
    "critter",
    "ore",
    "dairy",
    "other",
  ]);
  for (const r of recipes) {
    for (const req of r.requirements) {
      if (req.ingredient && !ingredientIds.has(req.ingredient))
        warnings.push(`${r.id}: unknown ingredient ref ${req.ingredient}`);
      if (req.category && !CATEGORIES.has(req.category))
        warnings.push(`${r.id}: bad category ${req.category}`);
      for (const id of req.anyOf ?? [])
        if (!ingredientIds.has(id))
          warnings.push(`${r.id}: unknown anyOf id ${id}`);
    }
  }
  const recipeIds = new Set();
  for (const r of recipes) {
    if (recipeIds.has(r.id)) warnings.push(`duplicate recipe id ${r.id}`);
    recipeIds.add(r.id);
  }

  // Icon files and curated descriptions are enrichment layers maintained
  // alongside the generated data. Preserve them across regeneration so the
  // pipeline is idempotent instead of silently stripping UI metadata.
  const readExisting = (file) => {
    const filePath = path.join(OUT_DIR, file);
    if (!existsSync(filePath)) return [];
    try {
      return JSON.parse(readFileSync(filePath, "utf8"));
    } catch {
      return [];
    }
  };
  const previousIngredients = new Map(
    readExisting("ingredients.json").map((ingredient) => [
      ingredient.id,
      ingredient,
    ]),
  );
  for (const ingredient of ingredients) {
    const previous = previousIngredients.get(ingredient.id);
    if (!ingredient.icon && previous?.icon) ingredient.icon = previous.icon;
    if (!ingredient.description && previous?.description)
      ingredient.description = previous.description;
  }
  const previousRecipes = new Map(
    readExisting("recipes.json").map((recipe) => [recipe.id, recipe]),
  );
  for (const recipe of recipes) {
    const previous = previousRecipes.get(recipe.id);
    if (!recipe.icon && previous?.icon) recipe.icon = previous.icon;
    if (!recipe.description && previous?.description)
      recipe.description = previous.description;
  }

  writeFileSync(
    path.join(OUT_DIR, "ingredients.json"),
    JSON.stringify(ingredients, null, 2) + "\n",
  );
  writeFileSync(
    path.join(OUT_DIR, "recipes.json"),
    JSON.stringify(recipes, null, 2) + "\n",
  );

  console.log(
    `wrote ${ingredients.length} ingredients, ${recipes.length} recipes`,
  );
  const withEs = ingredients.filter((i) => i.name.es).length;
  const withLoc = ingredients.filter((i) => i.locations.length).length;
  console.log(`ingredients: es=${withEs} locations=${withLoc}`);
  console.log(`recipes: es=${recipes.filter((r) => r.name.es).length}`);
  if (warnings.length) {
    console.log("warnings:");
    for (const w of warnings) console.log("  -", w);
  }
}

// --------------------------------------------------------------- helpers

function parseFextraLocations(html) {
  const map = new Map();
  const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? "";
  const rows = table.match(/<tr[\s\S]*?<\/tr>/g) ?? [];
  for (const row of rows.slice(1)) {
    const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/g) ?? [];
    if (cells.length < 5) continue;
    const name = stripHtml(cells[0]).toLowerCase();
    const locCell = cells[4];
    let locs = (locCell.match(/<a[^>]*>[\s\S]*?<\/a>/g) ?? []).map(stripHtml);
    if (!locs.length) {
      const t = stripHtml(locCell);
      locs = t ? [t] : [];
    }
    map.set(name, [...new Set(locs.filter(Boolean))]);
  }
  return map;
}

function parseTingodLang(file) {
  const rows = parseCsv(readFileSync(file, "utf8"));
  const map = {};
  for (const r of rows) {
    const id = (r.id ?? "").trim();
    if (!id) continue;
    map[id] = { en: (r.en ?? "").trim(), es: (r.es ?? "").trim() };
  }
  return map;
}

/** Pull a top-level `const <name> = [ ... ]` JSON-ish array out of JS source. */
function extractJsArray(src, name) {
  const start = src.indexOf(`const ${name} = [`);
  if (start < 0) throw new Error(`${name} not found`);
  const open = src.indexOf("[", start);
  let depth = 0;
  let end = -1;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (!depth) {
        end = i;
        break;
      }
    }
  }
  return JSON.parse(src.slice(open, end + 1));
}

function normName(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Infer cook method from the recipe-book number ranges. */
function inferMethod(num) {
  if (num >= 147 && num <= 198) return "fire";
  if (num >= 199 && num <= 214) return "freeze";
  return "pot";
}

const GROUP_QTY = /(\d+|four)/i;

/** Dish-name prefix -> EffectId, used as a last-resort effect fallback. */
const PREFIX_EFFECT = {
  hearty: "hearty",
  enduring: "enduring",
  energizing: "energizing",
  hasty: "hasty",
  spicy: "spicy",
  chilly: "chilly",
  electro: "electro",
  fireproof: "fireproof",
  tough: "tough",
  sneaky: "sneaky",
  mighty: "mighty",
  sticky: "sticky",
  bright: "bright",
  warding: "warding",
  sunny: "gloomy",
};

function prefixEffect(name) {
  const first = name.split(/\s+/)[0]?.toLowerCase();
  return PREFIX_EFFECT[first] ?? null;
}

/** Convert finder ingredient entries into RecipeRequirement[]. */
function toRequirements(finderEntry, warnings) {
  // Failure dishes: express as the class of material that produces them.
  if (finderEntry.name === "Dubious Food")
    return [{ category: "monster", qty: 1 }];
  if (finderEntry.name === "Rock-Hard Food")
    return [{ category: "ore", qty: 1 }];
  const reqs = [];
  const critterIds = []; // elixirs list alternative critters as flat ids
  const isElixir = /elixir$/i.test(finderEntry.name);
  const seenGroups = new Set(); // finder repeats "Any N different X" per slot
  for (const ing of finderEntry.ingredients) {
    if (typeof ing === "string") {
      const id = ID_ALIAS[ing] ?? ing;
      if (DROP_FROM_ANYOF.has(ing)) {
        warnings.push(`${finderEntry.name}: dropped pseudo-id ${ing}`);
        continue;
      }
      if (isElixir) critterIds.push(id);
      else reqs.push({ ingredient: id, qty: 1 });
      continue;
    }
    if (ing.ids?.includes("monster-part")) {
      reqs.push({ category: "monster", qty: 1 });
      continue;
    }
    const ids = [
      ...new Set(
        (ing.ids ?? [])
          .filter((id) => !DROP_FROM_ANYOF.has(id))
          .map((id) => ID_ALIAS[id] ?? id),
      ),
    ];
    if (!ids.length) {
      warnings.push(`${finderEntry.name}: empty group ${ing.label}`);
      continue;
    }
    if (seenGroups.has(ing.label)) continue;
    seenGroups.add(ing.label);
    const m = GROUP_QTY.exec(ing.label ?? "");
    const qty = m
      ? m[1].toLowerCase() === "four"
        ? 4
        : parseInt(m[1], 10)
      : 1;
    reqs.push({ anyOf: ids, qty });
  }
  if (critterIds.length) {
    reqs.unshift(
      critterIds.length === 1
        ? { ingredient: critterIds[0], qty: 1 }
        : { anyOf: critterIds, qty: 1 },
    );
  }
  return reqs;
}

await main();
