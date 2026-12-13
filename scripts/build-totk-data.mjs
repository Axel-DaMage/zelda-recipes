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

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { get as httpsGet } from 'node:https'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'src', 'data', 'totk')

const args = process.argv.slice(2)
const OFFLINE = args.includes('--offline')
const CACHE = args.includes('--cache')
  ? args[args.indexOf('--cache') + 1]
  : '/tmp/totk-sources'

const REPOS = {
  guide: 'https://github.com/Castersen/TOTK-Cooking-Guide',
  tingod: 'https://github.com/tingod/totk',
  finder: 'https://github.com/MattXcz/TOTK-Recipe-Finder',
}

const FEXTRA_URL =
  'https://zeldatearsofthekingdom.wiki.fextralife.com/Materials'

// ---------------------------------------------------------------- utilities

function slug(name) {
  return name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Minimal CSV parser supporting quoted fields with embedded commas/newlines. */
function parseCsv(text) {
  const rows = []
  let field = ''
  let row = []
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
    } else if (c === '"') {
      inQuotes = true
    } else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else {
      field += c
    }
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  const header = rows[0].map((h) => h.replace(/^﻿/, '').trim())
  return rows.slice(1).map((cells) => {
    const obj = {}
    header.forEach((h, i) => (obj[h] = cells[i] ?? ''))
    return obj
  })
}

function ensureRepo(name, url) {
  const dir = path.join(CACHE, name)
  if (!existsSync(dir)) {
    if (OFFLINE) throw new Error(`missing cached repo ${dir}`)
    console.log(`cloning ${url} -> ${dir}`)
    execFileSync('git', ['clone', '--depth', '1', url, dir], {
      stdio: 'inherit',
    })
  }
  return dir
}

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const req = (u, redirects = 0) => {
      httpsGet(
        u,
        { headers: { 'User-Agent': 'Mozilla/5.0 (totk-data-builder)' } },
        (res) => {
          if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirects < 5
          ) {
            res.resume()
            return req(res.headers.location, redirects + 1)
          }
          if (res.statusCode !== 200) {
            res.resume()
            return reject(new Error(`HTTP ${res.statusCode} for ${u}`))
          }
          let body = ''
          res.setEncoding('utf8')
          res.on('data', (c) => (body += c))
          res.on('end', () => resolve(body))
        },
      ).on('error', reject)
    }
    req(url)
  })
}

function stripHtml(s) {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&rsquo;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

// ------------------------------------------------------- schema value maps

/** materials.csv "Cooking Effect" -> EffectId (per scripts/SCHEMA.md) */
const MATERIAL_EFFECT = {
  LifeMaxUp: 'hearty',
  StaminaRecover: 'energizing',
  ExStaminaMaxUp: 'enduring',
  AllSpeed: 'hasty',
  MovingSpeed: 'hasty',
  ResistCold: 'spicy',
  ResistHot: 'chilly',
  ResistElectric: 'electro',
  ResistBurn: 'fireproof',
  DefenseUp: 'tough',
  DefenceUp: 'tough',
  QuietnessUp: 'sneaky',
  AttackUp: 'mighty',
  LifeRepair: 'gloomy',
  NotSlippy: 'sticky',
  SlipResistance: 'sticky',
  LightEmission: 'bright',
  Luminous: 'bright',
  MiasmaGuard: 'warding',
  // real buffs without a matching EffectId -> treated as none
  AttackUpHot: null,
  AttackUpCold: null,
  AttackUpThunderstorm: null,
  SwimSpeedUp: null,
}

/** recipe.csv "Effect" -> EffectId */
const RECIPE_EFFECT = {
  MaxLife: 'hearty',
  Guts: 'enduring',
  Stamina: 'energizing',
  SpeedUp: 'hasty',
  ResistCold: 'spicy',
  ResistHot: 'chilly',
  ResistElectric: 'electro',
  ResistBurn: 'fireproof',
  DefenseUp: 'tough',
  Silent: 'sneaky',
  AttackUp: 'mighty',
  ResistSlip: 'sticky',
  Light: 'bright',
}

/** TOTK-Recipe-Finder effect strings -> EffectId */
const FINDER_EFFECT = {
  Glow: 'bright',
  'Stamina recovery': 'energizing',
  'Gloom recovery': 'warding', // dark-clump dishes grant gloom protection
  'Attack up': 'mighty',
  'Heat resistance': 'chilly',
  'Defense up': 'tough',
  'Movement speed up': 'hasty',
  'Stealth up': 'sneaky',
  'Shock resistance': 'electro',
  'Cold resistance': 'spicy',
  'Slip resistance': 'sticky',
}

const METHOD = {
  'Cooking Pot': 'pot',
  Fire: 'fire',
  Freeze: 'freeze',
  'Hot Spring': 'hot-spring',
}

const CRITTER_CATEGORIES = new Set(['Insect', 'Frog', 'Lizard', 'Fairy'])
const MONSTER_CATEGORIES = new Set([
  'Enemy',
  'EnemyBlade',
  'EnemyBlunt',
  'EnemyGuts',
  'EnemyHammer',
  'EnemyWhip',
])

const BOOST_DAIRY = new Set([
  'Bird Egg',
  'Fresh Milk',
  'Hateno Cheese',
  'Goat Butter',
])
const BOOST_SEASONING = new Set([
  'Courser Bee Honey',
  'Hylian Rice',
  'Tabantha Wheat',
  'Cane Sugar',
  'Goron Spice',
  'Monster Extract',
  'Oil Jar',
  'Dark Clump',
  'Rock Salt',
])

/** MaterialCategory (+name) -> IngredientCategory */
function mapCategory(row) {
  const c = row.MaterialCategory
  const n = row.Name
  switch (c) {
    case 'Fruit':
      return 'fruit'
    case 'Plant':
      return 'vegetable'
    case 'Mushroom':
      return 'mushroom'
    case 'Fish':
      return 'fish'
    case 'Meat':
      return 'meat'
    case 'Ore':
      return 'ore'
    case 'Zonanium':
      return n.includes('Zonaite') ? 'ore' : 'other'
    case 'Boost':
      if (BOOST_DAIRY.has(n)) return 'dairy'
      if (BOOST_SEASONING.has(n)) return 'seasoning'
      return 'other' // nuts, star fragment
    default:
      if (CRITTER_CATEGORIES.has(c)) return 'critter'
      if (MONSTER_CATEGORIES.has(c)) return 'monster'
      return 'other' // FireWoodBundle, AncientBlade, etc.
  }
}

/** Can it go in a cooking pot and produce a real dish/elixir? */
function isCookable(row) {
  const c = row.MaterialCategory
  if (['Ore', 'Zonanium', 'AncientBlade'].includes(c)) return false
  if (["Wood", 'Hylian Pine Cone', "King's Scale"].includes(row.Name))
    return false
  return true
}

// Ids used by TOTK-Recipe-Finder that are not real TOTK materials
// (BOTW leftovers or generic placeholders inside "any" groups).
const DROP_FROM_ANYOF = new Set([
  'hearty-durian', // botw only
  'hearty-blueshell-snail', // botw only
  'gemstone',
  'monster-part',
  'wood',
])

// Finder id -> our ingredient id, where the finder uses an alias.
const ID_ALIAS = {
  'cave-fish': 'glowing-cave-fish', // no separate "Cave Fish" material in TOTK
}

// Castersen recipe name -> finder recipe name, where they differ.
const FINDER_NAME_ALIAS = {
  'fried bananas': 'fried banana',
  milk: 'warm milk',
}

// ------------------------------------------------------------------- main

async function main() {
  mkdirSync(CACHE, { recursive: true })
  mkdirSync(OUT_DIR, { recursive: true })

  const guideDir = ensureRepo('guide', REPOS.guide)
  const tingodDir = ensureRepo('tingod', REPOS.tingod)
  const finderDir = ensureRepo('finder', REPOS.finder)

  // --- fextralife materials table -> locations ---------------------------
  const fextraCache = path.join(CACHE, 'fextra-materials.html')
  let fextraHtml
  if (OFFLINE || existsSync(fextraCache)) {
    fextraHtml = readFileSync(fextraCache, 'utf8')
  } else {
    console.log(`fetching ${FEXTRA_URL}`)
    fextraHtml = await fetchText(FEXTRA_URL)
    writeFileSync(fextraCache, fextraHtml)
  }
  const locationsByName = parseFextraLocations(fextraHtml)

  // --- tingod language sheets: actor id -> {en, es} ------------------------
  const materialNames = parseTingodLang(
    path.join(tingodDir, 'data/category/totk_materials.csv'),
  )
  const foodNames = parseTingodLang(
    path.join(tingodDir, 'data/category/totk_food.csv'),
  )

  // --- TOTK-Recipe-Finder catalog (embedded JS arrays) ---------------------
  const finderSrc = readFileSync(path.join(finderDir, 'app.js'), 'utf8')
  const finderRecipes = extractJsArray(finderSrc, 'recipeCatalog')

  // --- Castersen datamined CSVs --------------------------------------------
  const materials = parseCsv(
    readFileSync(path.join(guideDir, 'assets/csv/materials.csv'), 'utf8'),
  )
  const recipeRows = parseCsv(
    readFileSync(path.join(guideDir, 'assets/csv/recipe.csv'), 'utf8'),
  )

  // ============================== ingredients =============================
  const warnings = []
  const ingredients = []
  for (const row of materials) {
    const names = materialNames[row.ActorName]
    const en = (names?.en || row.Name).trim()
    const es = names?.es?.trim() || undefined
    if (!names) warnings.push(`no tingod names for ${row.ActorName} (${en})`)
    const effect =
      row['Cooking Effect'] && row['Cooking Effect'] !== '-'
        ? (MATERIAL_EFFECT[row['Cooking Effect']] ?? null)
        : null
    const hearts = parseFloat(row['Hearts Recovered'])
    const potency = parseFloat(row['Cooking Effect Level'])
    const boost = parseFloat(row['Cooking Effect Time Boost Duration (Raw)'])
    const ing = {
      id: slug(en),
      name: es && es !== en ? { en, es } : { en },
      category: mapCategory(row),
      hearts: Number.isFinite(hearts) ? hearts : 0,
      effect,
      locations: locationsByName.get(en.toLowerCase()) ?? [],
      cookable: isCookable(row),
    }
    if (effect && Number.isFinite(potency)) ing.potency = potency
    if (Number.isFinite(boost)) ing.duration = boost
    if (CRITTER_CATEGORIES.has(row.MaterialCategory)) ing.critter = true
    ingredients.push(ing)
  }

  const seenIds = new Set()
  for (const ing of ingredients) {
    if (seenIds.has(ing.id)) warnings.push(`duplicate ingredient id ${ing.id}`)
    seenIds.add(ing.id)
  }

  // ================================ recipes ===============================
  // Castersen recipe.csv is in recipe-book order: num = 1-based row index.
  const finderByName = new Map()
  for (const r of finderRecipes) {
    const key = normName(r.name)
    if (!finderByName.has(key)) finderByName.set(key, [])
    finderByName.get(key).push(r)
  }

  const recipes = []
  const usedFinder = new Set()
  for (let i = 0; i < recipeRows.length; i++) {
    const row = recipeRows[i]
    const num = i + 1
    const en = row.Name.trim()
    const actor = row.ActorName.trim()
    const food = foodNames[actor]
    const es = food?.es?.trim() || undefined
    if (!food) warnings.push(`no tingod food names for ${actor} (${en})`)

    const lookupName = FINDER_NAME_ALIAS[normName(en)] ?? normName(en)
    const candidates = finderByName.get(lookupName) ?? []
    const finder = candidates.find((f) => !usedFinder.has(f))
    if (finder) {
      usedFinder.add(finder)
      if (String(num) !== finder.number.replace(/\s*\(.*\)/, '')) {
        warnings.push(
          `num mismatch ${en}: book ${num} vs finder ${finder.number}`,
        )
      }
    } else {
      warnings.push(`no finder entry for #${num} ${en}`)
    }

    const requirements = finder ? toRequirements(finder, warnings) : []
    const csvEffect =
      row.Effect && row.Effect !== '-' ? RECIPE_EFFECT[row.Effect] : null
    const finderEffect = finder ? FINDER_EFFECT[finder.effect] : null

    const recipe = {
      id: slug(en),
      num,
      name: es && es !== en ? { en, es } : { en },
      method: METHOD[row['Cooking Method'].trim()] ?? 'pot',
      requirements,
      effect: csvEffect ?? finderEffect ?? prefixEffect(en),
    }
    if (finder && Number.isFinite(finder.hearts)) recipe.hearts = finder.hearts
    recipes.push(recipe)
  }

  // Variants present only in the finder catalog (e.g. "1 (Variant)").
  for (const f of finderRecipes) {
    if (usedFinder.has(f)) continue
    const num = parseInt(f.number, 10)
    const en = f.name.trim()
    const requirements = toRequirements(f, warnings)
    const recipe = {
      id: slug(en),
      num,
      name: { en },
      method: inferMethod(num),
      requirements,
      effect: FINDER_EFFECT[f.effect] ?? prefixEffect(en),
    }
    if (Number.isFinite(f.hearts)) recipe.hearts = f.hearts
    recipes.push(recipe)
    warnings.push(`added finder-only recipe ${f.number} ${en}`)
  }

  // Sort by book number, keeping variants after the base entry.
  recipes.sort(
    (a, b) => (a.num ?? 0) - (b.num ?? 0) || a.id.localeCompare(b.id),
  )

  // ---- validation ---------------------------------------------------------
  const ingredientIds = new Set(ingredients.map((i) => i.id))
  const CATEGORIES = new Set([
    'fruit',
    'vegetable',
    'mushroom',
    'meat',
    'fish',
    'seasoning',
    'monster',
    'critter',
    'ore',
    'dairy',
    'other',
  ])
  for (const r of recipes) {
    for (const req of r.requirements) {
      if (req.ingredient && !ingredientIds.has(req.ingredient))
        warnings.push(`${r.id}: unknown ingredient ref ${req.ingredient}`)
      if (req.category && !CATEGORIES.has(req.category))
        warnings.push(`${r.id}: bad category ${req.category}`)
      for (const id of req.anyOf ?? [])
        if (!ingredientIds.has(id))
          warnings.push(`${r.id}: unknown anyOf id ${id}`)
    }
  }
  const recipeIds = new Set()
  for (const r of recipes) {
    if (recipeIds.has(r.id)) warnings.push(`duplicate recipe id ${r.id}`)
    recipeIds.add(r.id)
  }

  writeFileSync(
    path.join(OUT_DIR, 'ingredients.json'),
    JSON.stringify(ingredients, null, 2) + '\n',
  )
  writeFileSync(
    path.join(OUT_DIR, 'recipes.json'),
    JSON.stringify(recipes, null, 2) + '\n',
  )

  console.log(`wrote ${ingredients.length} ingredients, ${recipes.length} recipes`)
  const withEs = ingredients.filter((i) => i.name.es).length
  const withLoc = ingredients.filter((i) => i.locations.length).length
  console.log(`ingredients: es=${withEs} locations=${withLoc}`)
  console.log(`recipes: es=${recipes.filter((r) => r.name.es).length}`)
  if (warnings.length) {
    console.log('warnings:')
    for (const w of warnings) console.log('  -', w)
  }
}

// --------------------------------------------------------------- helpers

function parseFextraLocations(html) {
  const map = new Map()
  const table = html.match(/<table[\s\S]*?<\/table>/)?.[0] ?? ''
  const rows = table.match(/<tr[\s\S]*?<\/tr>/g) ?? []
  for (const row of rows.slice(1)) {
    const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/g) ?? []
    if (cells.length < 5) continue
    const name = stripHtml(cells[0]).toLowerCase()
    const locCell = cells[4]
    let locs = (locCell.match(/<a[^>]*>[\s\S]*?<\/a>/g) ?? []).map(stripHtml)
    if (!locs.length) {
      const t = stripHtml(locCell)
      locs = t ? [t] : []
    }
    map.set(name, [...new Set(locs.filter(Boolean))])
  }
  return map
}

function parseTingodLang(file) {
  const rows = parseCsv(readFileSync(file, 'utf8'))
  const map = {}
  for (const r of rows) {
    const id = (r.id ?? '').trim()
    if (!id) continue
    map[id] = { en: (r.en ?? '').trim(), es: (r.es ?? '').trim() }
  }
  return map
}

/** Pull a top-level `const <name> = [ ... ]` JSON-ish array out of JS source. */
function extractJsArray(src, name) {
  const start = src.indexOf(`const ${name} = [`)
  if (start < 0) throw new Error(`${name} not found`)
  const open = src.indexOf('[', start)
  let depth = 0
  let end = -1
  for (let i = open; i < src.length; i++) {
    const c = src[i]
    if (c === '[') depth++
    else if (c === ']') {
      depth--
      if (!depth) {
        end = i
        break
      }
    }
  }
  return JSON.parse(src.slice(open, end + 1))
}

function normName(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Infer cook method from the recipe-book number ranges. */
function inferMethod(num) {
  if (num >= 147 && num <= 198) return 'fire'
  if (num >= 199 && num <= 214) return 'freeze'
  return 'pot'
}

const GROUP_QTY = /(\d+|four)/i

/** Dish-name prefix -> EffectId, used as a last-resort effect fallback. */
const PREFIX_EFFECT = {
  hearty: 'hearty',
  enduring: 'enduring',
  energizing: 'energizing',
  hasty: 'hasty',
  spicy: 'spicy',
  chilly: 'chilly',
  electro: 'electro',
  fireproof: 'fireproof',
  tough: 'tough',
  sneaky: 'sneaky',
  mighty: 'mighty',
  sticky: 'sticky',
  bright: 'bright',
  warding: 'warding',
  sunny: 'gloomy',
}

function prefixEffect(name) {
  const first = name.split(/\s+/)[0]?.toLowerCase()
  return PREFIX_EFFECT[first] ?? null
}

/** Convert finder ingredient entries into RecipeRequirement[]. */
function toRequirements(finderEntry, warnings) {
  // Failure dishes: express as the class of material that produces them.
  if (finderEntry.name === 'Dubious Food')
    return [{ category: 'monster', qty: 1 }]
  if (finderEntry.name === 'Rock-Hard Food') return [{ category: 'ore', qty: 1 }]
  const reqs = []
  const critterIds = [] // elixirs list alternative critters as flat ids
  const isElixir = /elixir$/i.test(finderEntry.name)
  const seenGroups = new Set() // finder repeats "Any N different X" per slot
  for (const ing of finderEntry.ingredients) {
    if (typeof ing === 'string') {
      const id = ID_ALIAS[ing] ?? ing
      if (DROP_FROM_ANYOF.has(ing)) {
        warnings.push(`${finderEntry.name}: dropped pseudo-id ${ing}`)
        continue
      }
      if (isElixir) critterIds.push(id)
      else reqs.push({ ingredient: id, qty: 1 })
      continue
    }
    if (ing.ids?.includes('monster-part')) {
      reqs.push({ category: 'monster', qty: 1 })
      continue
    }
    const ids = [
      ...new Set(
        (ing.ids ?? [])
          .filter((id) => !DROP_FROM_ANYOF.has(id))
          .map((id) => ID_ALIAS[id] ?? id),
      ),
    ]
    if (!ids.length) {
      warnings.push(`${finderEntry.name}: empty group ${ing.label}`)
      continue
    }
    if (seenGroups.has(ing.label)) continue
    seenGroups.add(ing.label)
    const m = GROUP_QTY.exec(ing.label ?? '')
    const qty = m ? (m[1].toLowerCase() === 'four' ? 4 : parseInt(m[1], 10)) : 1
    reqs.push({ anyOf: ids, qty })
  }
  if (critterIds.length) {
    reqs.unshift(
      critterIds.length === 1
        ? { ingredient: critterIds[0], qty: 1 }
        : { anyOf: critterIds, qty: 1 },
    )
  }
  return reqs
}

await main()
