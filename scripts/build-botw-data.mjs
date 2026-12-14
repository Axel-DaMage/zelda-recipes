#!/usr/bin/env node
/**
 * build-botw-data.mjs — generates src/data/botw/{ingredients,recipes}.json
 *
 * Sources:
 *  - Hyrule Compendium API v3 (MIT)       → locations (and cross-checks)
 *  - savage13/cooking (BSD-2, datamined)  → hearts, effects, potency, duration,
 *                                          cook tags, recipe match table, roast items
 *  - zealousAnemone/botw-recipes          → dish names/heart ranges, elixir
 *                                          critter lists, open-flame/frozen mapping
 *
 * Run: node scripts/build-botw-data.mjs
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'src', 'data', 'botw')

const URL = {
  compendium: 'https://api.hyrule-compendium.com/v3/compendium/all',
  cookItems: 'https://raw.githubusercontent.com/savage13/cooking/master/cook_items.json',
  names: 'https://raw.githubusercontent.com/savage13/cooking/master/names.json',
  cookRecipes: 'https://raw.githubusercontent.com/savage13/cooking/master/cook_recipes.json',
  dishRepo: 'https://raw.githubusercontent.com/zealousAnemone/botw-recipes/master/recipes.json',
  elixirs: 'https://raw.githubusercontent.com/zealousAnemone/botw-recipes/master/elixirs.json',
  openFlame: 'https://raw.githubusercontent.com/zealousAnemone/botw-recipes/master/openFlame.json',
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fetch ${url} → HTTP ${res.status}`)
  return res.json()
}

const slug = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Game effect ids (ActorParam) → schema EffectId, per scripts/SCHEMA.md */
const EFFECT_MAP = {
  LifeMaxUp: 'hearty',
  ExGutsMaxUp: 'enduring',
  GutsRecover: 'energizing',
  StaminaRecover: 'energizing',
  MovingSpeed: 'hasty',
  ResistCold: 'spicy',
  ResistHot: 'chilly',
  ResistElectric: 'electro',
  Fireproof: 'fireproof',
  DefenseUp: 'tough',
  DefenceUp: 'tough',
  Quietness: 'sneaky',
  AttackUp: 'mighty',
}

/** cook tag → default IngredientCategory */
const TAG_CATEGORY = {
  CookFruit: 'fruit',
  CookMushroom: 'mushroom',
  CookPlant: 'vegetable',
  CookMeat: 'meat',
  CookFish: 'fish',
  CookInsect: 'critter',
  CookEnemy: 'monster',
  CookOre: 'ore',
  CookSpice: 'seasoning',
}

/** reclassifications away from the tag default (by ingredient id) */
const CATEGORY_OVERRIDE = {
  // nuts — tagged CookSpice in game data but they are foraged food
  acorn: 'other',
  'chickaloo-tree-nut': 'other',
  // dairy aisle
  'fresh-milk': 'dairy',
  'goat-butter': 'dairy',
  'bird-egg': 'dairy',
  // misc
  'monster-extract': 'other',
  wood: 'other',
  'star-fragment': 'other',
  // dragon parts (CookSpice tag, duration boosters — not elixir monster parts)
  'dinraals-scale': 'other',
  'dinraals-claw': 'other',
  'shard-of-dinraals-fang': 'other',
  'shard-of-dinraals-horn': 'other',
  'naydras-scale': 'other',
  'naydras-claw': 'other',
  'shard-of-naydras-fang': 'other',
  'shard-of-naydras-horn': 'other',
  'faroshs-scale': 'other',
  'faroshs-claw': 'other',
  'shard-of-faroshs-fang': 'other',
  'shard-of-faroshs-horn': 'other',
  fairy: 'critter',
}

/** Locations for items the Compendium API does not cover */
const LOCATION_FALLBACK = {
  'raw-meat': ['Dropped by boars, foxes and other small mammals'],
  'raw-prime-meat': ['Dropped by large mammals (bears, wolves, moose, buffalo)'],
  'raw-gourmet-meat': ['Dropped by large mammals (rare)'],
  'raw-bird-drumstick': ['Dropped by small birds (sparrows, pigeons)'],
  'raw-bird-thigh': ['Dropped by large birds (ducks, herons, seagulls)'],
  'raw-whole-bird': ['Dropped by large birds (rare)'],
  'bird-egg': ['Bird nests in trees and on cliffs', 'Stables'],
  'fresh-milk': ['Hateno Village general store', 'Stables'],
  'goat-butter': ['Kakariko Village general store', 'Rito Village general store'],
  'hylian-rice': ['Kakariko Village general store', 'Hateno Village general store'],
  'tabantha-wheat': ['Rito Village general store', 'Cut grass in Tabantha'],
  'cane-sugar': ['Goron City general store', 'Rito Village general store', 'Lurelin Village'],
  'rock-salt': ['Ore deposits', 'General stores'],
  'goron-spice': ['Goron City general store'],
  'monster-extract': ["Kilton's Fang and Bone shop"],
  acorn: ['Forest floors under trees', 'Dropped by squirrels'],
  'chickaloo-tree-nut': ['Forest floors under trees', 'Dropped by sparrows'],
  flint: ['Ore deposits'],
  amber: ['Ore deposits'],
  opal: ['Ore deposits'],
  topaz: ['Ore deposits', 'Rare ore deposits'],
  ruby: ['Rare ore deposits', 'Stone Talus'],
  sapphire: ['Rare ore deposits', 'Stone Talus'],
  diamond: ['Rare ore deposits (rare)', 'Stone Talus (rare)'],
  'luminous-stone': ["Luminous ore deposits (Zora's Domain, Eldin)"],
  wood: ['Felled trees across Hyrule'],
  'star-fragment': ['Shooting stars at night', 'Dropped by Lynels (rare)'],
  fairy: ['Great Fairy Fountains', 'Around stables once fairies are freed'],
  'dinraals-scale': ['Dinraal — Eldin Mountains, Tanagar Canyon'],
  'dinraals-claw': ['Dinraal — Eldin Mountains, Tanagar Canyon'],
  'shard-of-dinraals-fang': ['Dinraal — Eldin Mountains, Tanagar Canyon'],
  'shard-of-dinraals-horn': ['Dinraal — Eldin Mountains, Tanagar Canyon'],
  'naydras-scale': ['Naydra — Mount Lanayru, Lanayru Promenade'],
  'naydras-claw': ['Naydra — Mount Lanayru, Lanayru Promenade'],
  'shard-of-naydras-fang': ['Naydra — Mount Lanayru, Lanayru Promenade'],
  'shard-of-naydras-horn': ['Naydra — Mount Lanayru, Lanayru Promenade'],
  'faroshs-scale': ['Farosh — Lake Floria, Riola Spring'],
  'faroshs-claw': ['Farosh — Lake Floria, Riola Spring'],
  'shard-of-faroshs-fang': ['Farosh — Lake Floria, Riola Spring'],
  'shard-of-faroshs-horn': ['Farosh — Lake Floria, Riola Spring'],
}

/** open-flame product names corrected to canonical in-game names (datamined) */
const ROAST_NAME_FIX = {
  'Roasted Big Hearty Truffle': 'Toasted Big Hearty Truffle',
  'Roasted Harty Durian': 'Roasted Hearty Durian',
  'Toasty Hearty Truffle': 'Toasted Hearty Truffle',
}

/** dish-name aliases for matching savage13 rows ↔ zealousAnemone hearts */
const DISH_ALIAS = {
  copiousmeatskewers: 'copiousmeatskewer',
  copiousmushroomskewers: 'copiousmushroomskewer',
  copiousseafoodskewers: 'copiousseafoodskewer',
  pepperseafood: 'pepperedseafood',
  meatstuffedpumpkin: 'meatstuffedpumpkins',
}
const dishKey = (s) => {
  const k = s.toLowerCase().replace(/[^a-z0-9]/g, '')
  return DISH_ALIAS[k] ?? k
}

const ELIXIR_EFFECT = {
  Chilly: 'chilly',
  Electro: 'electro',
  Energizing: 'energizing',
  Enduring: 'enduring',
  Fireproof: 'fireproof',
  Hasty: 'hasty',
  Hearty: 'hearty',
  Mighty: 'mighty',
  Sneaky: 'sneaky',
  Spicy: 'spicy',
  Tough: 'tough',
}

// ---------------------------------------------------------------------------

const [compendium, cookItems, names, cookRecipes, dishRepo, elixirsRepo, openFlameRepo] =
  await Promise.all([
    fetchJson(URL.compendium),
    fetchJson(URL.cookItems),
    fetchJson(URL.names),
    fetchJson(URL.cookRecipes),
    fetchJson(URL.dishRepo),
    fetchJson(URL.elixirs),
    fetchJson(URL.openFlame),
  ])

// ---- ingredients ----------------------------------------------------------

// dedupe actor variants (Item_Plant vs Item_PlantGet, Animal_* vs Item_*Get,
// Item_Enemy_* vs Item_Enemy_Put_*) by display name
const groups = new Map()
for (const [key, v] of Object.entries(cookItems)) {
  if (v.roast_item) continue
  if (!v.tags.length && v.name !== 'Fairy') continue // non-cookable junk
  if (!groups.has(v.name)) groups.set(v.name, [])
  groups.get(v.name).push({ key, v })
}

const tagOf = (v) => v.tags[0] ?? (v.name === 'Fairy' ? 'CookInsect' : null)

// compendium lookups by slug: locations for entries, drop-name → monster locations
const compendiumLoc = new Map()
const dropLoc = new Map()
for (const e of compendium.data) {
  if (e.common_locations?.length) compendiumLoc.set(slug(e.name), e.common_locations)
  if (e.category === 'monsters' && e.common_locations?.length) {
    for (const d of e.drops ?? []) {
      const s = slug(d)
      if (!dropLoc.has(s)) dropLoc.set(s, new Set())
      for (const l of e.common_locations) dropLoc.get(s).add(l)
    }
  }
}

const ingredients = []
for (const [name, rows] of groups) {
  // representative: prefer Animal_* / *Get / plain keys over _Put_ variants
  const rep =
    rows.find((r) => !r.key.includes('_Put_')) ?? rows[0]
  const v = rep.v
  const id = slug(name)
  const tag = tagOf(v)
  const category = CATEGORY_OVERRIDE[id] ?? TAG_CATEGORY[tag] ?? 'other'

  const hp = Math.max(...rows.map((r) => r.v.hp))
  const effect = [...rows].map((r) => r.v.effect).find(Boolean) ?? ''
  const potency = Math.max(...rows.map((r) => r.v.potency))
  const timeBoost = v.time_boost // from representative (avoids _Put_ inflation)

  const locations =
    compendiumLoc.get(id) ??
    (dropLoc.has(id) ? [...dropLoc.get(id)] : LOCATION_FALLBACK[id] ?? [])

  const ing = {
    id,
    name: { en: name },
    category,
    hearts: hp / 4,
    effect: EFFECT_MAP[effect] ?? null,
    locations,
    cookable: true,
  }
  if (potency > 0) ing.potency = potency
  if (timeBoost > 0) ing.duration = timeBoost
  if (tag === 'CookInsect' || name === 'Fairy') ing.critter = true
  ingredients.push(ing)
}
// same category precedence as TotK's in-game order, then alphabetical —
// alphabetical-category sorting made the inventory/picker look arbitrary
const CATEGORY_ORDER = ["fruit", "mushroom", "vegetable", "meat", "seasoning", "dairy", "other", "fish", "critter", "ore", "monster"];
ingredients.sort((a, b) => (CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category)) || a.id.localeCompare(b.id))

const byName = new Map(ingredients.map((i) => [i.name.en, i.id]))
const byTag = new Map()
for (const [, rows] of groups) {
  const v = rows.find((r) => !r.key.includes('_Put_'))?.v ?? rows[0].v
  for (const t of v.tags) {
    if (!byTag.has(t)) byTag.set(t, [])
    byTag.get(t).push(slug(v.name))
  }
}

const idFor = (displayName) => byName.get(displayName) ?? null

// ---- pot recipes (datamined recipe table) ---------------------------------

/** resolve an actor key or display name to our ingredient id */
const actorId = (a) => idFor(names[a] ?? a)

const reqFromTags = (tagGroup) => {
  const ids = [...new Set(tagGroup.flatMap((t) => byTag.get(t) ?? []))]
  const cats = new Set(ids.map((i) => ingredients.find((x) => x.id === i).category))
  return cats.size === 1 ? { category: [...cats][0], qty: 1 } : { anyOf: ids, qty: 1 }
}

const reqFromActors = (actorGroup) => {
  const ids = actorGroup.map(actorId).filter(Boolean)
  return ids.length === 1 ? { ingredient: ids[0], qty: 1 } : { anyOf: ids, qty: 1 }
}

// hearts lookup from zealousAnemone dish data
const dishHearts = new Map()
for (const r of dishRepo.data ?? dishRepo) {
  if (r.item) dishHearts.set(dishKey(r.item), r.minHeartsRestored)
}
for (const r of elixirsRepo.data ?? elixirsRepo) {
  if (r.item) dishHearts.set(dishKey(r.item), r.minHeartsRestored)
}

const recipes = []
const usedIds = new Set()
const uniqId = (base) => {
  let id = base
  let n = 2
  while (usedIds.has(id)) id = `${base}-${n++}`
  usedIds.add(id)
  return id
}
const seenSig = new Set()

// group datamined rows by dish; within a dish emit the smallest requirement
// set first so the canonical variant gets the clean slug
const dishRows = new Map()
for (const row of cookRecipes) {
  const requirements = []
  if (row.num === 1) {
    // strict single-ingredient row: flat actor list OR flat tag list
    if (row.actors.length) requirements.push(reqFromActors(row.actors))
    else if (row.tags.length) requirements.push(reqFromTags(row.tags))
  } else {
    for (const g of row.tags) requirements.push(reqFromTags(Array.isArray(g) ? g : [g]))
    for (const g of row.actors) requirements.push(reqFromActors(Array.isArray(g) ? g : [g]))
  }
  if (!requirements.length) continue
  const sig = JSON.stringify(requirements)
  if (!dishRows.has(row.name)) dishRows.set(row.name, [])
  if (dishRows.get(row.name).some((r) => JSON.stringify(r) === sig)) continue
  dishRows.get(row.name).push(requirements)
}
for (const [name, variants] of dishRows) {
  variants.sort((a, b) => a.length - b.length)
  for (const requirements of variants) {
    const sig = name + '|' + JSON.stringify(requirements)
    if (seenSig.has(sig)) continue
    seenSig.add(sig)
    const rec = {
      id: uniqId(slug(name)),
      name: { en: name },
      method: 'pot',
      requirements,
      effect: null,
    }
    const h = dishHearts.get(dishKey(name))
    if (typeof h === 'number') rec.hearts = h
    recipes.push(rec)
  }
}

// ---- named elixirs ---------------------------------------------------------

for (const e of elixirsRepo.data ?? elixirsRepo) {
  const critters = e.requirements
    .map((s) => s.replace(/\s*\*+\s*$/, '').trim())
    .map(idFor)
    .filter(Boolean)
  const prefix = e.item.split(' ')[0]
  const rec = {
    id: uniqId(slug(e.item)),
    name: { en: e.item },
    method: 'pot',
    requirements: [
      critters.length === 1
        ? { ingredient: critters[0], qty: 1 }
        : { anyOf: critters, qty: 1 },
      { category: 'monster', qty: 1 },
    ],
    effect: ELIXIR_EFFECT[prefix] ?? null,
  }
  const h = dishHearts.get(dishKey(e.item))
  if (typeof h === 'number') rec.hearts = h
  recipes.push(rec)
}

// ---- roasted / frozen / hot-spring dishes ---------------------------------

const OPENFLAME_NAME_FIX = {
  'Endura Carrot?': 'Endura Carrot',
}
for (const entry of openFlameRepo.data ?? openFlameRepo) {
  const srcName = OPENFLAME_NAME_FIX[entry.item] ?? entry.item
  const srcId = idFor(srcName)
  if (!srcId) {
    console.warn(`openFlame: unknown ingredient '${entry.item}'`)
    continue
  }
  if (entry.openFlame) {
    const name = ROAST_NAME_FIX[entry.openFlame.name] ?? entry.openFlame.name
    recipes.push({
      id: uniqId(slug(name)),
      name: { en: name },
      method: 'fire',
      requirements: [{ ingredient: srcId, qty: 1 }],
      hearts: entry.openFlame.heartsRestored,
      effect: null,
    })
  }
  if (entry.frozen) {
    const name = ROAST_NAME_FIX[entry.frozen.name] ?? entry.frozen.name
    recipes.push({
      id: uniqId(slug(name)),
      name: { en: name },
      method: 'freeze',
      requirements: [{ ingredient: srcId, qty: 1 }],
      hearts: entry.frozen.heartsRestored,
      effect: 'chilly', // frozen dishes all grant low-level heat resistance
    })
  }
}
// egg variants missing from the open-flame source (datamined Item_Roast_51 / Item_Boiled_01)
recipes.push({
  id: uniqId('campfire-egg'),
  name: { en: 'Campfire Egg' },
  method: 'fire',
  requirements: [{ ingredient: 'bird-egg', qty: 1 }],
  hearts: 1.5,
  effect: null,
})
recipes.push({
  id: uniqId('hard-boiled-egg'),
  name: { en: 'Hard-Boiled Egg' },
  method: 'hot-spring',
  requirements: [{ ingredient: 'bird-egg', qty: 1 }],
  hearts: 1.5,
  effect: null,
})

// Copious dishes require different material types, not several copies of
// the same material. The datamined table expresses those as repeated slots;
// consolidate them into one distinct requirement.
for (const recipe of recipes) {
  if (!recipe.name.en.startsWith('Copious ')) continue
  const groups = new Map()
  for (const req of recipe.requirements) {
    const key = JSON.stringify({ ...req, qty: 1 })
    if (!groups.has(key)) groups.set(key, { ...req, qty: 0, distinct: true })
    groups.get(key).qty++
  }
  recipe.requirements = [...groups.values()]
}

// Fruitcake has two fruit slots with overlapping candidate sets. They are
// distinct slots: one apple cannot satisfy both sides of the recipe.
const fruitcake = recipes.find((recipe) => recipe.id === 'fruitcake')
if (fruitcake) {
  for (const req of fruitcake.requirements.filter((req) => req.anyOf)) {
    req.distinct = true
    req.distinctKey = 'fruitcake-fruit'
  }
}

// ---- validation -----------------------------------------------------------

const CATEGORIES = new Set([
  'fruit', 'vegetable', 'mushroom', 'meat', 'fish', 'seasoning',
  'monster', 'critter', 'ore', 'dairy', 'other',
])
const EFFECTS = new Set([
  'none', 'hearty', 'enduring', 'energizing', 'hasty', 'spicy', 'chilly',
  'electro', 'fireproof', 'tough', 'sneaky', 'mighty', 'sticky', 'bright',
  'warding', 'gloomy',
])
const METHODS = new Set(['pot', 'fire', 'freeze', 'hot-spring'])
const errors = []
const ingIds = new Set(ingredients.map((i) => i.id))
const ingDupes = ingredients.length - ingIds.size
if (ingDupes) errors.push(`${ingDupes} duplicate ingredient ids`)
for (const i of ingredients) {
  if (!CATEGORIES.has(i.category)) errors.push(`ingredient ${i.id}: bad category ${i.category}`)
  if (i.effect !== null && !EFFECTS.has(i.effect)) errors.push(`ingredient ${i.id}: bad effect`)
  if (typeof i.hearts !== 'number') errors.push(`ingredient ${i.id}: bad hearts`)
}
for (const r of recipes) {
  if (!METHODS.has(r.method)) errors.push(`recipe ${r.id}: bad method`)
  if (r.effect !== null && !EFFECTS.has(r.effect)) errors.push(`recipe ${r.id}: bad effect`)
  for (const q of r.requirements) {
    const refs = [q.ingredient, ...(q.anyOf ?? [])].filter(Boolean)
    if (!q.ingredient && !q.category && !q.anyOf) errors.push(`recipe ${r.id}: empty requirement`)
    if (q.category && !CATEGORIES.has(q.category)) errors.push(`recipe ${r.id}: bad category`)
    for (const ref of refs) if (!ingIds.has(ref)) errors.push(`recipe ${r.id}: unknown ingredient '${ref}'`)
  }
}
if (errors.length) {
  console.error('VALIDATION FAILED')
  for (const e of errors) console.error(' -', e)
  process.exit(1)
}

// ---- write -----------------------------------------------------------------

// Preserve curated icon/description enrichment across regeneration.
async function readExisting(file) {
  try {
    return JSON.parse(await readFile(join(OUT_DIR, file), 'utf8'))
  } catch {
    return []
  }
}
const previousIngredients = new Map(
  (await readExisting('ingredients.json')).map((ingredient) => [ingredient.id, ingredient]),
)
for (const ingredient of ingredients) {
  const previous = previousIngredients.get(ingredient.id)
  if (!ingredient.icon && previous?.icon) ingredient.icon = previous.icon
  if (!ingredient.description && previous?.description)
    ingredient.description = previous.description
  if (!ingredient.name.es && previous?.name?.es)
    ingredient.name.es = previous.name.es
}
const previousRecipes = new Map(
  (await readExisting('recipes.json')).map((recipe) => [recipe.id, recipe]),
)
for (const recipe of recipes) {
  const previous = previousRecipes.get(recipe.id)
  if (!recipe.icon && previous?.icon) recipe.icon = previous.icon
  if (!recipe.description && previous?.description)
    recipe.description = previous.description
  if (!recipe.name.es && previous?.name?.es) recipe.name.es = previous.name.es
}

await mkdir(OUT_DIR, { recursive: true })
await writeFile(join(OUT_DIR, 'ingredients.json'), JSON.stringify(ingredients, null, 2) + '\n')
await writeFile(join(OUT_DIR, 'recipes.json'), JSON.stringify(recipes, null, 2) + '\n')

const methods = {}
for (const r of recipes) methods[r.method] = (methods[r.method] ?? 0) + 1
console.log(`ingredients: ${ingredients.length}`)
console.log(`recipes: ${recipes.length} (${Object.entries(methods).map(([m, n]) => `${m}:${n}`).join(', ')})`)
console.log(`ingredients without locations: ${ingredients.filter((i) => !i.locations.length).map((i) => i.id).join(', ') || 'none'}`)
