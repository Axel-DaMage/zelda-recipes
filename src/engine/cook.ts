import type {
  EffectId,
  GameData,
  Ingredient,
  LocalizedText,
  Recipe,
} from "../types";

/** Inventory = ingredient id -> quantity owned */
export type Inventory = Record<string, number>;

export interface CookedResult {
  /** matched recipe card, if any */
  recipe: Recipe | null;
  name: LocalizedName;
  hearts: number;
  effect: EffectId | null;
  /** timed-effect level (1-3); 0 for instantaneous effects or no effect */
  effectLevel: number;
  /** raw potency points contributed by ingredients carrying the final effect */
  effectPower: number;
  /** buff duration in seconds, 0 when the effect is instantaneous or absent */
  duration: number;
  /** what kind of result */
  kind: "meal" | "elixir" | "dubious" | "rock-hard";
  used: { ingredient: Ingredient; qty: number }[];
}

type LocalizedName = LocalizedText;

type TimedEffectRule = {
  tier2: number;
  /** absent when the effect caps at level 2 */
  tier3?: number;
  /** extra seconds contributed by each ingredient carrying this effect */
  effectBonus: number;
};

/**
 * Datamined cooking rules shared by BotW and TotK. The total duration of a
 * timed buff is:
 *
 *   30s per material in the pot
 * + effectBonus per material carrying the resulting effect
 * + each monster part's time value (per copy)
 * + special food/dragon-part time bonuses (once per unique material)
 *
 * capped at 30:00. `Ingredient.duration` in the JSON data is the bonus above
 * the universal 30 seconds, which is exactly how the datamined sources encode
 * `Cooking Effect Time Boost Duration`.
 */
const TIMED_EFFECT_RULES: Partial<Record<EffectId, TimedEffectRule>> = {
  hasty: { tier2: 5, tier3: 7, effectBonus: 30 },
  spicy: { tier2: 6, effectBonus: 120 },
  chilly: { tier2: 6, effectBonus: 120 },
  electro: { tier2: 4, tier3: 6, effectBonus: 120 },
  fireproof: { tier2: 7, effectBonus: 120 },
  tough: { tier2: 5, tier3: 7, effectBonus: 20 },
  sneaky: { tier2: 6, tier3: 9, effectBonus: 90 },
  mighty: { tier2: 5, tier3: 7, effectBonus: 20 },
  sticky: { tier2: 5, tier3: 7, effectBonus: 90 },
  bright: { tier2: 5, tier3: 7, effectBonus: 90 },
  warding: { tier2: 2, tier3: 3, effectBonus: 120 },
  rapid: { tier2: 6, tier3: 9, effectBonus: 90 },
  scorching: { tier2: 6, tier3: 9, effectBonus: 30 },
  biting: { tier2: 6, tier3: 9, effectBonus: 30 },
  stormy: { tier2: 6, tier3: 9, effectBonus: 30 },
};

const MAX_POT_SLOTS = 5;
const MAX_EFFECT_DURATION = 30 * 60;

export function isTimedEffect(effect: EffectId | null | undefined): boolean {
  return !!effect && effect in TIMED_EFFECT_RULES;
}

export function maxEffectLevel(effect: EffectId | null | undefined): number {
  if (!effect || !isTimedEffect(effect)) return 0;
  return TIMED_EFFECT_RULES[effect]?.tier3 == null ? 2 : 3;
}

const ingredientMaps = new WeakMap<GameData, Map<string, Ingredient>>();

function byId(data: GameData): Map<string, Ingredient> {
  let map = ingredientMaps.get(data);
  if (!map) {
    map = new Map(data.ingredients.map((i) => [i.id, i]));
    ingredientMaps.set(data, map);
  }
  return map;
}

function requirementCandidates(
  req: Recipe["requirements"][number],
  data: GameData,
): Ingredient[] {
  if (req.ingredient) {
    const ingredient = byId(data).get(req.ingredient);
    return ingredient ? [ingredient] : [];
  }
  if (req.anyOf) {
    const ids = [...new Set(req.anyOf)];
    return ids
      .map((id) => byId(data).get(id))
      .filter((i): i is Ingredient => !!i);
  }
  return data.ingredients.filter((i) => i.category === req.category);
}

function requiredUnits(recipe: Recipe): number {
  return recipe.requirements.reduce((sum, req) => sum + req.qty, 0);
}

function ingredientScore(
  ingredient: Ingredient,
  desired: EffectId | null,
): number {
  const effectScore =
    desired && ingredient.effect === desired
      ? 10000 + (ingredient.potency ?? 1) * 100
      : 0;
  const neutralScore = !ingredient.effect ? 1000 : 0;
  return (
    effectScore +
    neutralScore +
    (ingredient.hearts ?? 0) * 10 +
    (ingredient.duration ?? 0) / 10
  );
}

function addQty(picks: Inventory, id: string, qty: number): void {
  picks[id] = (picks[id] ?? 0) + qty;
}

function effectUnits(
  inventory: Inventory,
  data: GameData,
  effect: EffectId,
  { includeCritters = false }: { includeCritters?: boolean } = {},
): Ingredient[] {
  const inv = byId(data);
  const units: Ingredient[] = [];
  for (const [id, owned] of Object.entries(inventory)) {
    const ingredient = inv.get(id);
    if (
      !ingredient ||
      !ingredient.cookable ||
      ingredient.effect !== effect ||
      ingredient.category === "monster" ||
      (!includeCritters && ingredient.critter)
    ) {
      continue;
    }
    for (let n = 0; n < Math.min(owned, MAX_POT_SLOTS); n++)
      units.push(ingredient);
  }
  return units.sort(
    (a, b) =>
      (b.potency ?? 1) - (a.potency ?? 1) ||
      b.hearts - a.hearts ||
      a.id.localeCompare(b.id),
  );
}

function remainingQty(
  inventory: Inventory,
  picks: Inventory,
  id: string,
): number {
  return Math.max(0, (inventory[id] ?? 0) - (picks[id] ?? 0));
}

function fillerCompatibilityScore(
  ingredient: Ingredient,
  picks: Inventory,
  data: GameData,
  anchoredRecipe = false,
): number {
  const inv = byId(data);
  const categories = new Set(
    Object.keys(picks)
      .map((id) => inv.get(id)?.category)
      .filter(Boolean),
  );
  const hasMeat = categories.has("meat");
  const hasFish = categories.has("fish");
  if (anchoredRecipe) return 0;
  let score = 0;
  // Protein-vs-protein additions often change the base dish (meat+fish becomes
  // a mixed fry). Prefer plant/fruit/seasoning carriers when filling a protein
  // dish, while keeping same-protein carriers natural for seafood dishes.
  if (!anchoredRecipe && hasMeat && !hasFish && ingredient.category === "fish")
    score -= 500;
  if (!anchoredRecipe && hasFish && !hasMeat && ingredient.category === "meat")
    score -= 500;
  // Mushrooms and wild greens have their own cross-recipes with proteins;
  // using them as mere buff fillers often turns the pot into another dish.
  if (
    !anchoredRecipe &&
    (hasMeat || hasFish) &&
    ["mushroom", "vegetable"].includes(ingredient.category)
  )
    score -= 300;
  // Conversely, adding fish/meat or mushrooms to a fruit/seasoning dessert is
  // a common way to fall out of the intended recipe family.
  if (
    !anchoredRecipe &&
    !hasMeat &&
    !hasFish &&
    ["fish", "meat", "mushroom"].includes(ingredient.category)
  )
    score -= 300;
  if (categories.has(ingredient.category)) score += 120;
  if (["fruit", "seasoning", "dairy"].includes(ingredient.category))
    score += 60;
  if (ingredient.category === "vegetable") score += 20;
  return score;
}

/**
 * Build concrete ingredient picks satisfying a recipe. When `desired` is set,
 * flexible slots prefer ingredients carrying that effect and remaining pot
 * slots are filled with compatible same-effect ingredients. The five-slot pot
 * limit and the one-effect-per-dish rule are both enforced.
 */
function buildPicksUncached(
  recipe: Recipe,
  inventory: Inventory,
  data: GameData,
  desired: EffectId | null = null,
): Inventory | null {
  const units = requiredUnits(recipe);
  if (units > MAX_POT_SLOTS) return null;

  interface Slot {
    reqIndex: number;
    req: Recipe["requirements"][number];
    candidates: Ingredient[];
  }

  const slots: Slot[] = [];
  recipe.requirements.forEach((req, reqIndex) => {
    let candidates = requirementCandidates(req, data).filter((i) => i.cookable);
    if (desired) {
      candidates = candidates.filter((i) => !i.effect || i.effect === desired);
    }
    candidates = [...candidates].sort(
      (a, b) => ingredientScore(b, desired) - ingredientScore(a, desired),
    );
    for (let n = 0; n < req.qty; n++) slots.push({ reqIndex, req, candidates });
  });

  slots.sort((a, b) => a.candidates.length - b.candidates.length);

  const picks: Inventory = {};
  const distinctUsed = new Map<string, Set<string>>();
  let searchNodes = 0;
  const SEARCH_NODE_LIMIT = 50000;

  const search = (slotIndex: number): boolean => {
    if (++searchNodes > SEARCH_NODE_LIMIT) return false;
    if (slotIndex >= slots.length) return true;
    const slot = slots[slotIndex];
    for (const candidate of slot.candidates) {
      if (remainingQty(inventory, picks, candidate.id) <= 0) continue;
      const distinctKey = slot.req.distinctKey ?? String(slot.reqIndex);
      const distinct = distinctUsed.get(distinctKey) ?? new Set<string>();
      if (slot.req.distinct && distinct.has(candidate.id)) continue;

      addQty(picks, candidate.id, 1);
      distinct.add(candidate.id);
      distinctUsed.set(distinctKey, distinct);
      if (search(slotIndex + 1)) return true;
      distinct.delete(candidate.id);
      picks[candidate.id]!--;
      if (!picks[candidate.id]) delete picks[candidate.id];
    }
    return false;
  };

  if (!search(0)) return null;

  if (desired) {
    const inv = byId(data);
    const pickedEffects = new Set(
      Object.keys(picks)
        .map((id) => inv.get(id)?.effect)
        .filter(Boolean) as EffectId[],
    );
    if ([...pickedEffects].some((effect) => effect !== desired)) return null;

    let openSlots = MAX_POT_SLOTS - units;
    if (!pickedEffects.has(desired) && openSlots <= 0) return null;

    // Fill unused pot slots with the strongest compatible effect materials.
    // This models effect variants such as Meat Skewer + four Mighty Bananas.
    // Exact-material recipes (Fried Bananas, omelets, pastries...) are strongly
    // anchored: same-effect seafood/mushroom fillers can raise the level
    // without changing the dish. Category-only skewers are more fragile because
    // mushroom/protein combinations have their own recipes.
    const anchoredRecipe = recipe.requirements.some((req) => req.ingredient);
    const preferredEffectUnits = effectUnits(inventory, data, desired).sort(
      (a, b) =>
        fillerCompatibilityScore(b, picks, data, anchoredRecipe) -
          fillerCompatibilityScore(a, picks, data, anchoredRecipe) ||
        (b.potency ?? 1) - (a.potency ?? 1) ||
        b.hearts - a.hearts ||
        a.id.localeCompare(b.id),
    );
    const compatibleUnits = preferredEffectUnits.filter(
      (ingredient) =>
        fillerCompatibilityScore(ingredient, picks, data, anchoredRecipe) >= 0,
    );
    const firstPassUnits = compatibleUnits.length
      ? compatibleUnits
      : preferredEffectUnits;
    const addedTypes = new Set<string>();
    for (const ingredient of firstPassUnits) {
      if (openSlots <= 0) break;
      // Diversify equal-potency types first: stacking identical materials is
      // valid, but using another same-power carrier can be required to cross
      // a level threshold when part of the base recipe already consumed one.
      if (addedTypes.has(ingredient.id)) continue;
      if (remainingQty(inventory, picks, ingredient.id) <= 0) continue;
      addQty(picks, ingredient.id, 1);
      addedTypes.add(ingredient.id);
      openSlots--;
    }

    // If scarcity or sorting left effect slots unused, greedily add more units.
    const secondPassUnits = [...firstPassUnits, ...preferredEffectUnits];
    for (const ingredient of secondPassUnits) {
      while (
        openSlots > 0 &&
        remainingQty(inventory, picks, ingredient.id) > 0
      ) {
        addQty(picks, ingredient.id, 1);
        openSlots--;
      }
      if (!openSlots) break;
    }

    const finalEffects = new Set(
      Object.keys(picks)
        .map((id) => inv.get(id)?.effect)
        .filter(Boolean) as EffectId[],
    );
    if (!finalEffects.has(desired) || finalEffects.size !== 1) return null;
  }

  return picks;
}

const picksCache = new WeakMap<GameData, Map<string, Inventory | null>>();

function inventorySignature(
  inventory: Inventory,
  data: GameData,
  recipe: Recipe,
  desired: EffectId | null,
): string {
  const relevant = new Set<string>();
  for (const req of recipe.requirements) {
    for (const ingredient of requirementCandidates(req, data))
      relevant.add(ingredient.id);
  }
  if (desired) {
    for (const ingredient of data.ingredients) {
      if (
        ingredient.effect === desired &&
        ingredient.cookable &&
        !ingredient.critter
      ) {
        relevant.add(ingredient.id);
      }
    }
  }
  return [...relevant]
    .sort()
    .filter((id) => (inventory[id] ?? 0) > 0)
    .map((id) => `${id}:${Math.min(inventory[id] ?? 0, MAX_POT_SLOTS)}`)
    .join("|");
}

/** Cached wrapper around the recipe allocator. Results are copied before being
 * returned so callers can treat them as mutable working objects. */
export function buildPicks(
  recipe: Recipe,
  inventory: Inventory,
  data: GameData,
  desired: EffectId | null = null,
): Inventory | null {
  let cache = picksCache.get(data);
  if (!cache) {
    cache = new Map();
    picksCache.set(data, cache);
  }
  const key = `${recipe.id}|${desired ?? "-"}|${inventorySignature(inventory, data, recipe, desired)}`;
  if (cache.has(key)) {
    const cached = cache.get(key);
    return cached ? { ...cached } : null;
  }
  const result = buildPicksUncached(recipe, inventory, data, desired);
  if (cache.size > 10000) cache.clear();
  cache.set(key, result ? { ...result } : null);
  return result ? { ...result } : null;
}

/** Check whether a recipe can be cooked from an inventory. */
export function canCook(
  recipe: Recipe,
  inventory: Inventory,
  data: GameData,
): boolean {
  return buildPicks(recipe, inventory, data) !== null;
}

/** All recipes cookable from the current inventory. */
export function cookableRecipes(
  data: GameData,
  inventory: Inventory,
): Recipe[] {
  const score = (r: Recipe) =>
    (r.effect ? 100 : 0) + (r.hearts ?? 0) + (r.method === "pot" ? 1 : 0);
  return data.recipes
    .filter((r) => canCook(r, inventory, data))
    .sort((a, b) => score(b) - score(a));
}

function dishPrefix(effect: EffectId): { en: string; es: string } {
  const prefixes: Partial<Record<EffectId, { en: string; es: string }>> = {
    hearty: { en: "Hearty", es: "vivaz" },
    enduring: { en: "Enduring", es: "fortalecedor" },
    energizing: { en: "Energizing", es: "vigorizante" },
    hasty: { en: "Hasty", es: "de la prisa" },
    spicy: { en: "Spicy", es: "picante" },
    chilly: { en: "Chilly", es: "refrescante" },
    electro: { en: "Electro", es: "electrorresistente" },
    fireproof: { en: "Fireproof", es: "ignífugo" },
    tough: { en: "Tough", es: "robusto" },
    sneaky: { en: "Sneaky", es: "sigiloso" },
    mighty: { en: "Mighty", es: "de fuerza" },
    sticky: { en: "Sticky", es: "adherente" },
    bright: { en: "Bright", es: "luminoso" },
    warding: { en: "Warding", es: "antiespectral" },
    gloomy: { en: "Sunny", es: "soleado" },
    rapid: { en: "Rapid", es: "acuoso" },
    scorching: { en: "Scorching", es: "candente" },
    biting: { en: "Biting", es: "glacial" },
    stormy: { en: "Stormy", es: "atronador" },
  };
  return prefixes[effect] ?? { en: "", es: "" };
}

function effectfulMealName(
  base: LocalizedName,
  effect: EffectId | null,
): LocalizedName {
  if (!effect) return base;
  const prefix = dishPrefix(effect);
  if (!prefix.en) return base;
  if (base.en.toLowerCase().startsWith(prefix.en.toLowerCase() + " "))
    return base;
  return {
    // Languages without a compositional prefix rule keep their localized base
    // name (effect badge still conveys the effect in the UI).
    ...base,
    en: `${prefix.en} ${base.en}`,
    es: base.es ? `${base.es} ${prefix.es}` : undefined,
  };
}

function calculateTimedEffect(
  flat: Ingredient[],
  effect: EffectId | null,
): { level: number; power: number; duration: number } {
  if (!effect || !isTimedEffect(effect))
    return { level: 0, power: 0, duration: 0 };
  const rule = TIMED_EFFECT_RULES[effect]!;
  const effectItems = flat.filter((i) => i.effect === effect);
  const power = effectItems.reduce((sum, i) => sum + (i.potency ?? 1), 0);
  const level =
    rule.tier3 != null && power >= rule.tier3 ? 3 : power >= rule.tier2 ? 2 : 1;

  let duration = 30 * flat.length + rule.effectBonus * effectItems.length;
  const uniqueNeutralBonus = new Set<string>();
  for (const ingredient of flat) {
    const bonus = ingredient.duration ?? 0;
    if (!bonus) continue;
    if (ingredient.category === "monster") {
      // Monster-part time is intrinsic to each part, so duplicates count fully.
      duration += bonus;
    } else if (!uniqueNeutralBonus.has(ingredient.id)) {
      // Food, spice and dragon-part bonuses only apply once per unique type.
      uniqueNeutralBonus.add(ingredient.id);
      duration += bonus;
    }
  }

  return { level, power, duration: Math.min(duration, MAX_EFFECT_DURATION) };
}

function recipeMatchScore(recipe: Recipe, pickedCount: number): number {
  const units = requiredUnits(recipe);
  const exact = recipe.requirements.filter((r) => r.ingredient).length;
  const specificity = recipe.requirements.reduce((sum, req) => {
    if (req.ingredient) return sum + 10;
    if (req.anyOf) return sum + Math.max(1, 8 - Math.min(req.anyOf.length, 8));
    return sum + 2;
  }, 0);
  const coverage = units / Math.max(1, pickedCount);
  return units * 100 + exact * 25 + specificity + coverage * 20;
}

function bestRecipeMatch(
  flat: Ingredient[],
  pickInv: Inventory,
  data: GameData,
): Recipe | null {
  if (!flat.length) return null;
  let best: { recipe: Recipe; score: number } | null = null;
  for (const recipe of data.recipes) {
    if (recipe.method !== "pot") continue;
    // Cheap necessary-condition rejection before invoking the allocator:
    // every exact requirement must be present and every flexible slot needs
    // at least one represented candidate in the actual pot contents.
    let possible = true;
    for (const req of recipe.requirements) {
      if (req.ingredient) {
        if ((pickInv[req.ingredient] ?? 0) < req.qty) possible = false;
      } else if (
        !requirementCandidates(req, data).some((i) => (pickInv[i.id] ?? 0) > 0)
      ) {
        possible = false;
      }
      if (!possible) break;
    }
    if (!possible) continue;
    if (!buildPicks(recipe, pickInv, data)) continue;
    const score = recipeMatchScore(recipe, flat.length);
    if (
      !best ||
      score > best.score ||
      (score === best.score && (recipe.num ?? 999) < (best.recipe.num ?? 999))
    ) {
      best = { recipe, score };
    }
  }
  return best?.recipe ?? null;
}

/**
 * Simulate dropping a selection of ingredients (max 5 in-game) into a cooking
 * pot. Implements the core cooking rules: hearts double, conflicting effects
 * cancel each other, critters require real monster parts for elixirs, timed
 * levels use datamined potency thresholds and duration uses the 30-minute cap.
 */
export function simulateCook(
  picks: { id: string; qty: number }[],
  data: GameData,
): CookedResult {
  const inv = byId(data);
  const items: { ingredient: Ingredient; qty: number }[] = picks
    .filter((p) => p.qty > 0)
    .map((p) => ({
      ingredient: inv.get(p.id)!,
      qty: Math.min(p.qty, MAX_POT_SLOTS),
    }))
    .filter((x) => x.ingredient && x.ingredient.cookable);

  const flat: Ingredient[] = items
    .flatMap((x) => Array(Math.min(x.qty, MAX_POT_SLOTS)).fill(x.ingredient))
    .slice(0, MAX_POT_SLOTS);
  let hearts = Math.ceil(flat.reduce((s, i) => s + i.hearts, 0) * 2 * 10) / 10;

  const effects = new Set(
    flat.map((i) => i.effect).filter(Boolean) as EffectId[],
  );
  const effect: EffectId | null = effects.size === 1 ? [...effects][0] : null;
  const timed = calculateTimedEffect(flat, effect);
  const effectPower = effect
    ? flat
        .filter((i) => i.effect === effect)
        .reduce((sum, i) => sum + (i.potency ?? 1), 0)
    : 0;

  const regularCritters = flat.filter((i) => i.critter && i.id !== "fairy");
  const hasFairy = flat.some((i) => i.id === "fairy");
  const hasMonsterPart = flat.some((i) => i.category === "monster");

  let kind: CookedResult["kind"] = "meal";
  if (regularCritters.length || hasMonsterPart) {
    // Unlike meals, elixirs do not merely cancel conflicting effects: mixing
    // effect categories in a critter/monster-part pot spoils the result.
    kind =
      regularCritters.length && hasMonsterPart && effects.size <= 1
        ? "elixir"
        : "dubious";
  }
  if (hasFairy && !regularCritters.length && !hasMonsterPart) kind = "meal";
  if (flat.length === 0) kind = "rock-hard";
  const hasRockHardMaterial = flat.some(
    (i) =>
      i.category === "ore" ||
      ["wood", "hylian-pine-cone", "kings-scale"].includes(i.id),
  );
  // Inedible mineral/wood materials spoil the whole pot and take precedence
  // even over dubious critter/monster combinations.
  if (hasRockHardMaterial) {
    kind = "rock-hard";
    hearts = 0.25;
  }
  const successful = kind === "meal" || kind === "elixir";

  const pickInv: Inventory = {};
  for (const x of items) pickInv[x.ingredient.id] = x.qty;
  const match = kind === "meal" ? bestRecipeMatch(flat, pickInv, data) : null;

  const baseName: LocalizedName =
    kind === "elixir"
      ? elixirName(effect)
      : kind === "dubious"
        ? {
            en: "Dubious Food",
            es: "Comida dudosa",
            fr: "Plat douteux",
            de: "Dubiose Matsche",
            it: "Poltiglia",
            ja: "微妙な料理",
          }
        : kind === "rock-hard"
          ? {
              en: "Rock-Hard Food",
              es: "Comida pétrea",
              fr: "Plat brise-dents",
              de: "Harter Brocken",
              it: "Cibo durissimo",
              ja: "硬すぎ料理",
            }
          : (match?.name ?? genericMealName(flat));

  return {
    recipe: match,
    name: kind === "meal" ? effectfulMealName(baseName, effect) : baseName,
    hearts,
    effect: successful ? effect : null,
    effectLevel: successful ? timed.level : 0,
    effectPower: successful ? effectPower : 0,
    duration: successful ? timed.duration : 0,
    kind,
    used: items,
  };
}

function elixirName(effect: EffectId | null): LocalizedName {
  const map: Record<string, LocalizedName> = {
    hearty: {
      en: "Hearty Elixir",
      es: "Elixir vivaz",
      fr: "Remède max",
      de: "Maxi-Medizin",
      it: "Pozione vivax",
      ja: "マックス薬",
    },
    energizing: {
      en: "Energizing Elixir",
      es: "Elixir vigorizante",
      fr: "Remède enduro",
      de: "Ausdauer-Medizin",
      it: "Pozione levafatica",
      ja: "がんばり薬",
    },
    enduring: {
      en: "Enduring Elixir",
      es: "Elixir fortalecedor",
      fr: "Remède vitalis",
      de: "Fitness-Medizin",
      it: "Pozione prendifiato",
      ja: "スタミナ薬",
    },
    hasty: {
      en: "Hasty Elixir",
      es: "Elixir de la prisa",
      fr: "Remède tempo",
      de: "Spurt-Medizin",
      it: "Pozione sprint",
      ja: "ゴーゴー薬",
    },
    spicy: {
      en: "Spicy Elixir",
      es: "Elixir picante",
      fr: "Remède pikpik",
      de: "Scharfe Medizin",
      it: "Pozione piccapicca",
      ja: "ピリ辛薬",
    },
    chilly: {
      en: "Chilly Elixir",
      es: "Elixir refrescante",
      fr: "Remède glagla",
      de: "Kühlungs-Medizin",
      it: "Pozione semifredda",
      ja: "ひんやり薬",
    },
    electro: {
      en: "Electro Elixir",
      es: "Elixir electrorresistente",
      fr: "Remède électro",
      de: "Elektro-Medizin",
      it: "Pozione isolante",
      ja: "エレキ薬",
    },
    fireproof: {
      en: "Fireproof Elixir",
      es: "Elixir ignífugo",
      fr: "Remède ignifus",
      de: "Brandschutz-Medizin",
      it: "Pozione ignifuga",
      ja: "燃えず薬",
    },
    tough: {
      en: "Tough Elixir",
      es: "Elixir robusto",
      fr: "Remède protecto",
      de: "Abwehr-Medizin",
      it: "Pozione scorzadura",
      ja: "カチコチ薬",
    },
    sneaky: {
      en: "Sneaky Elixir",
      es: "Elixir sigiloso",
      fr: "Remède silencio",
      de: "Scheich-Medizin",
      it: "Pozione furtiva",
      ja: "しのび薬",
    },
    mighty: {
      en: "Mighty Elixir",
      es: "Elixir de fuerza",
      fr: "Remède robusto",
      de: "Kraft-Medizin",
      it: "Pozione rinforzante",
      ja: "チカラ薬",
    },
    sticky: { en: "Sticky Elixir", es: "Elixir adherente" },
    bright: { en: "Bright Elixir", es: "Elixir luminoso" },
    warding: { en: "Warding Elixir", es: "Elixir antiespectral" },
  };
  return (
    (effect && map[effect]) ?? {
      en: "Elixir",
      es: "Elixir",
      fr: "Remède",
      de: "Medizin",
      it: "Pozione",
      ja: "薬",
    }
  );
}

function genericMealName(flat: Ingredient[]): LocalizedName {
  const cats = new Set(flat.map((i) => i.category));
  const has = (c: string) => cats.has(c as Ingredient["category"]);
  if (has("meat") || has("fish"))
    return {
      en: "Meat and Seafood Fry",
      es: "Salteado de carne y pescado",
      fr: "Grillade terre-mer",
      de: "Grillteller",
      it: "Grigliata mista",
      ja: "山海焼き",
    };
  if (has("fruit") && cats.size === 1)
    return {
      en: "Simmered Fruit",
      es: "Fruta hervida",
      fr: "Chutney de fruits",
      de: "Kochobst",
      it: "Frutta cotta",
      ja: "煮込み果実",
    };
  if (has("mushroom") && cats.size === 1)
    return {
      en: "Steamed Mushrooms",
      es: "Champiñones al vapor",
      fr: "Champis vapeur",
      de: "Dampfpilze",
      it: "Funghi al cartoccio",
      ja: "包み焼きキノコ",
    };
  if (has("vegetable"))
    return {
      en: "Veggie Mix",
      es: "Surtido de verduras",
      fr: "Assortiment de légumes",
      de: "Gemüsemix",
      it: "Mix di verdure",
      ja: "野菜ミックス",
    };
  return {
    en: "Mixed Dish",
    es: "Plato mixto",
    fr: "Plat mixte",
    de: "Gemischtes Gericht",
    it: "Piatto misto",
    ja: "ミックス料理",
  };
}

function picksKey(picks: { id: string; qty: number }[]): string {
  return picks
    .map((p) => `${p.id}:${p.qty}`)
    .sort()
    .join("|");
}

function inventoryFromPicks(picks: { id: string; qty: number }[]): Inventory {
  const inv: Inventory = {};
  for (const pick of picks) inv[pick.id] = (inv[pick.id] ?? 0) + pick.qty;
  return inv;
}

function resultKey(result: CookedResult): string {
  return picksKey(
    result.used.map((u) => ({ id: u.ingredient.id, qty: u.qty })),
  );
}

function resultSort(a: CookedResult, b: CookedResult): number {
  return (
    b.effectLevel - a.effectLevel ||
    b.duration - a.duration ||
    b.effectPower - a.effectPower ||
    b.hearts - a.hearts
  );
}

/** Build optimized elixir combinations from owned critters and monster parts. */
export function brewElixirs(
  inventory: Inventory,
  data: GameData,
  desired: EffectId | null = null,
  limit = 12,
): CookedResult[] {
  const inv = byId(data);
  const monsterUnits: Ingredient[] = [];
  for (const [id, owned] of Object.entries(inventory)) {
    const ingredient = inv.get(id);
    if (!ingredient?.cookable || ingredient.category !== "monster") continue;
    for (let n = 0; n < Math.min(owned, 4); n++) monsterUnits.push(ingredient);
  }
  monsterUnits.sort(
    (a, b) =>
      (b.duration ?? 40) - (a.duration ?? 40) || a.id.localeCompare(b.id),
  );
  if (!monsterUnits.length) return [];

  const critterEffects = [
    ...new Set(
      data.ingredients
        .filter(
          (i) =>
            i.critter &&
            i.id !== "fairy" &&
            i.effect &&
            (inventory[i.id] ?? 0) > 0,
        )
        .map((i) => i.effect!),
    ),
  ] as EffectId[];

  const results: CookedResult[] = [];
  for (const effect of critterEffects) {
    if (desired && effect !== desired) continue;
    const critters = effectUnits(inventory, data, effect, {
      includeCritters: true,
    }).filter((i) => i.critter);
    const foods = effectUnits(inventory, data, effect).filter(
      (i) => !i.critter,
    );
    for (
      let critterCount = 1;
      critterCount <= Math.min(4, critters.length);
      critterCount++
    ) {
      for (
        let foodCount = 0;
        foodCount <= Math.min(MAX_POT_SLOTS - critterCount - 1, foods.length);
        foodCount++
      ) {
        const monsterCount = Math.min(
          MAX_POT_SLOTS - critterCount - foodCount,
          monsterUnits.length,
        );
        if (monsterCount < 1) continue;
        const picks = [
          ...critters.slice(0, critterCount).map((i) => ({ id: i.id, qty: 1 })),
          ...foods.slice(0, foodCount).map((i) => ({ id: i.id, qty: 1 })),
          ...monsterUnits
            .slice(0, monsterCount)
            .map((i) => ({ id: i.id, qty: 1 })),
        ];
        const compact = Object.entries(inventoryFromPicks(picks)).map(
          ([id, qty]) => ({ id, qty }),
        );
        const result = simulateCook(compact, data);
        if (result.kind === "elixir" && result.effect === effect)
          results.push(result);
      }
    }
  }

  const unique = new Map<string, CookedResult>();
  for (const result of results.sort(resultSort)) {
    if (!unique.has(resultKey(result))) unique.set(resultKey(result), result);
  }
  const sorted = [...unique.values()].sort(resultSort);

  if (desired) return sorted.slice(0, limit);
  const bestPerEffect = new Map<EffectId, CookedResult>();
  for (const result of sorted) {
    if (result.effect && !bestPerEffect.has(result.effect))
      bestPerEffect.set(result.effect, result);
  }
  return [...bestPerEffect.values()].slice(0, limit);
}

const DRAGON_PART =
  /(?:dinraals|naydras|faroshs|light-dragons).*(?:horn|scale|claw|talon|fang|spike)|(?:horn|scale|claw|talon|fang|spike)-of-(?:dinraals|naydras|faroshs|light-dragons)/;

function mealFillers(
  inventory: Inventory,
  data: GameData,
  count: number,
  profile: "duration" | "no-dragon" | "hearts",
): Ingredient[] {
  const inv = byId(data);
  const units: { ingredient: Ingredient; copy: number }[] = [];
  for (const [id, owned] of Object.entries(inventory)) {
    const ingredient = inv.get(id);
    if (
      !ingredient?.cookable ||
      ingredient.effect ||
      ingredient.critter ||
      ingredient.category === "monster" ||
      ingredient.category === "ore" ||
      ingredient.id === "wood" ||
      ingredient.id === "monster-extract" ||
      (profile === "no-dragon" && DRAGON_PART.test(id))
    ) {
      continue;
    }
    for (let copy = 0; copy < Math.min(owned, count); copy++)
      units.push({ ingredient, copy });
  }
  units.sort((a, b) => {
    const bonusA = a.copy === 0 ? (a.ingredient.duration ?? 0) : 0;
    const bonusB = b.copy === 0 ? (b.ingredient.duration ?? 0) : 0;
    if (profile === "hearts") {
      return (
        b.ingredient.hearts - a.ingredient.hearts ||
        bonusB - bonusA ||
        a.ingredient.id.localeCompare(b.ingredient.id)
      );
    }
    return (
      bonusB - bonusA ||
      b.ingredient.hearts - a.ingredient.hearts ||
      a.ingredient.id.localeCompare(b.ingredient.id)
    );
  });
  return units.slice(0, count).map((u) => u.ingredient);
}

function suggestMealsForEffect(
  inventory: Inventory,
  data: GameData,
  desired: EffectId,
): CookedResult[] {
  const effectPool = effectUnits(inventory, data, desired);
  if (!effectPool.length) return [];

  const results: CookedResult[] = [];
  for (
    let effectCount = 1;
    effectCount <= Math.min(MAX_POT_SLOTS, effectPool.length);
    effectCount++
  ) {
    const effectItems = effectPool.slice(0, effectCount);
    for (const profile of ["duration", "no-dragon", "hearts"] as const) {
      const fillers = mealFillers(
        inventory,
        data,
        MAX_POT_SLOTS - effectCount,
        profile,
      );
      const rawPicks = [...effectItems, ...fillers].map((i) => ({
        id: i.id,
        qty: 1,
      }));
      const compact = Object.entries(inventoryFromPicks(rawPicks)).map(
        ([id, qty]) => ({ id, qty }),
      );
      const result = simulateCook(compact, data);
      if (result.kind === "meal" && result.effect === desired)
        results.push(result);
    }
  }

  const unique = new Map<string, CookedResult>();
  for (const result of results.sort(resultSort)) {
    if (!unique.has(resultKey(result))) unique.set(resultKey(result), result);
  }
  return [...unique.values()].sort(resultSort);
}

/**
 * Suggest optimized freeform meal combinations. Recipe-card matches are shown
 * separately by the UI; this function intentionally searches the pot itself:
 * strongest same-effect materials first, then duration/healing fillers, always
 * respecting the five-slot and one-effect rules.
 */
export function suggestCook(
  inventory: Inventory,
  data: GameData,
  desired: EffectId | null,
  limit = 5,
): CookedResult[] {
  if (!desired) {
    const effects = [
      ...new Set(
        data.ingredients
          .filter(
            (i) =>
              i.effect &&
              i.cookable &&
              !i.critter &&
              (inventory[i.id] ?? 0) > 0,
          )
          .map((i) => i.effect!),
      ),
    ] as EffectId[];
    return effects
      .flatMap((effect) =>
        suggestMealsForEffect(inventory, data, effect).slice(0, 1),
      )
      .sort(resultSort)
      .slice(0, limit);
  }
  return suggestMealsForEffect(inventory, data, desired).slice(0, limit);
}
