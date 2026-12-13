import type { EffectId, GameData, Ingredient, Recipe } from "../types";

/** Inventory = ingredient id -> quantity owned */
export type Inventory = Record<string, number>;

export interface CookedResult {
  /** matched recipe card, if any */
  recipe: Recipe | null;
  name: LocalizedName;
  hearts: number;
  effect: EffectId | null;
  effectLevel: number;
  /** buff duration in seconds, 0 when no effect */
  duration: number;
  /** what kind of result */
  kind: "meal" | "elixir" | "dubious" | "rock-hard";
  used: { ingredient: Ingredient; qty: number }[];
}

type LocalizedName = { en: string; es?: string };

const EFFECT_THRESHOLDS: Partial<Record<EffectId, [number, number]>> = {
  // [tier2, tier3] cumulative potency cutoffs (approximate game values)
  hearty: [Infinity, Infinity],
  enduring: [Infinity, Infinity],
  hasty: [5, 7],
  spicy: [6, 9],
  chilly: [6, 9],
  electro: [4, 8],
  fireproof: [7, 11],
  tough: [6, 9],
  sneaky: [6, 9],
  mighty: [7, 10],
  energizing: [Infinity, Infinity],
  sticky: [6, 9],
  bright: [6, 9],
  warding: [6, 9],
  gloomy: [Infinity, Infinity],
};

const ELIXIR_EFFECT_DEFAULT_DURATION = 30;

function byId(data: GameData): Map<string, Ingredient> {
  return new Map(data.ingredients.map((i) => [i.id, i]));
}

/** Check whether a recipe can be cooked from an inventory. */
export function canCook(
  recipe: Recipe,
  inventory: Inventory,
  data: GameData,
): boolean {
  const inv = byId(data);
  const need = [...recipe.requirements];
  const used: Record<string, number> = {};

  const take = (id: string, qty: number): boolean => {
    const owned = inventory[id] ?? 0;
    const already = used[id] ?? 0;
    if (owned - already >= qty) {
      used[id] = already + qty;
      return true;
    }
    return false;
  };

  // exact-ingredient requirements first
  for (const r of need.filter((r) => r.ingredient)) {
    if (!take(r.ingredient!, r.qty)) return false;
  }
  // group/category requirements
  for (const r of need.filter((r) => !r.ingredient)) {
    let remaining = r.qty;
    const candidates = r.anyOf
      ? r.anyOf
          .map((id) => byId(data).get(id))
          .filter((i): i is Ingredient => !!i)
      : data.ingredients.filter((i) => i.category === r.category);
    for (const ing of candidates) {
      if (remaining <= 0) break;
      const id = ing.id;
      if (!inv.has(id)) continue;
      while (remaining > 0 && take(id, 1)) remaining--;
    }
    if (remaining > 0) return false;
  }
  return true;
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

/**
 * Simulate dropping a selection of ingredients (max 5, with quantities)
 * into a cooking pot — simplified but faithful to game rules:
 * - hearts double when cooked
 * - single buff per dish: if effect-bearing items disagree, buff is lost
 * - critters need a monster part to produce an elixir
 */
export function simulateCook(
  picks: { id: string; qty: number }[],
  data: GameData,
): CookedResult {
  const inv = byId(data);
  const items: { ingredient: Ingredient; qty: number }[] = picks
    .filter((p) => p.qty > 0)
    .map((p) => ({ ingredient: inv.get(p.id)!, qty: p.qty }))
    .filter((x) => x.ingredient && x.ingredient.cookable);

  const flat: Ingredient[] = items.flatMap((x) =>
    Array(x.qty).fill(x.ingredient),
  );
  const hearts =
    Math.ceil(flat.reduce((s, i) => s + i.hearts, 0) * 2 * 10) / 10;

  const effects = new Set(
    flat.map((i) => i.effect).filter(Boolean) as EffectId[],
  );
  const effect: EffectId | null = effects.size === 1 ? [...effects][0] : null;
  const potency = flat.reduce(
    (s, i) => s + (i.potency ?? (i.effect ? 1 : 0)),
    0,
  );
  let effectLevel = 0;
  if (effect) {
    const [t2, t3] = EFFECT_THRESHOLDS[effect] ?? [Infinity, Infinity];
    effectLevel = potency >= t3 ? 3 : potency >= t2 ? 2 : 1;
  }
  const duration = effect
    ? flat.reduce(
        (s, i) => s + (i.duration ?? ELIXIR_EFFECT_DEFAULT_DURATION),
        0,
      )
    : 0;

  const hasCritter = flat.some((i) => i.critter);
  const hasMonsterPart = flat.some((i) => i.category === "monster");

  let kind: CookedResult["kind"] = "meal";
  if (hasCritter || hasMonsterPart) {
    kind = hasCritter && hasMonsterPart ? "elixir" : "dubious";
  }
  if (flat.length === 0) kind = "rock-hard";
  if (flat.every((i) => i.category === "ore" || i.category === "other")) {
    kind = "rock-hard";
  }

  // try to match a recipe card using the picked items as the inventory
  const pickInv: Inventory = {};
  for (const x of items) pickInv[x.ingredient.id] = x.qty;
  const match =
    kind === "meal"
      ? (data.recipes.find(
          (r) => r.method === "pot" && canCook(r, pickInv, data),
        ) ?? null)
      : null;

  const name: LocalizedName =
    kind === "elixir"
      ? elixirName(effect)
      : kind === "dubious"
        ? { en: "Dubious Food", es: "Comida dudosa" }
        : kind === "rock-hard"
          ? { en: "Rock-Hard Food", es: "Comida pétrea" }
          : (match?.name ?? genericMealName(flat));

  return {
    recipe: match,
    name,
    hearts,
    effect,
    effectLevel,
    duration,
    kind,
    used: items,
  };
}

function elixirName(effect: EffectId | null): LocalizedName {
  const map: Record<string, [string, string]> = {
    hearty: ["Hearty Elixir", "Elixir vivaz"],
    energizing: ["Energizing Elixir", "Elixir vigorizante"],
    enduring: ["Enduring Elixir", "Elixir fortalecedor"],
    hasty: ["Hasty Elixir", "Elixir de la prisa"],
    spicy: ["Spicy Elixir", "Elixir picante"],
    chilly: ["Chilly Elixir", "Elixir refrescante"],
    electro: ["Electro Elixir", "Elixir electrorresistente"],
    fireproof: ["Fireproof Elixir", "Elixir ignífugo"],
    tough: ["Tough Elixir", "Elixir robusto"],
    sneaky: ["Sneaky Elixir", "Elixir sigiloso"],
    mighty: ["Mighty Elixir", "Elixir de fuerza"],
    sticky: ["Sticky Elixir", "Elixir adherente"],
    bright: ["Bright Elixir", "Elixir luminoso"],
    warding: ["Warding Elixir", "Elixir antiespectral"],
  };
  const [en, es] = effect
    ? (map[effect] ?? ["Elixir", "Elixir"])
    : ["Elixir", "Elixir"];
  return { en, es };
}

function genericMealName(flat: Ingredient[]): LocalizedName {
  const cats = new Set(flat.map((i) => i.category));
  const has = (c: string) => cats.has(c as Ingredient["category"]);
  if (has("meat") || has("fish"))
    return { en: "Meat and Seafood Fry", es: "Salteado de carne y pescado" };
  if (has("fruit") && cats.size === 1)
    return { en: "Simmered Fruit", es: "Fruta hervida" };
  if (has("mushroom") && cats.size === 1)
    return { en: "Steamed Mushrooms", es: "Champiñones al vapor" };
  if (has("vegetable")) return { en: "Veggie Mix", es: "Surtido de verduras" };
  return { en: "Mixed Dish", es: "Plato mixto" };
}

/** Build the concrete ingredient picks that satisfy a recipe, or null. */
export function buildPicks(
  recipe: Recipe,
  inventory: Inventory,
  data: GameData,
): Inventory | null {
  const picks: Inventory = {};
  for (const req of recipe.requirements) {
    if (req.ingredient) {
      picks[req.ingredient] = (picks[req.ingredient] ?? 0) + req.qty;
      continue;
    }
    const candidates =
      req.anyOf ??
      data.ingredients
        .filter((i) => i.category === req.category && i.cookable)
        .map((i) => i.id);
    let left = req.qty;
    for (const id of candidates) {
      const avail = (inventory[id] ?? 0) - (picks[id] ?? 0);
      const takeN = Math.min(avail, left);
      if (takeN > 0) {
        picks[id] = (picks[id] ?? 0) + takeN;
        left -= takeN;
      }
      if (!left) break;
    }
    if (left > 0) return null;
  }
  return picks;
}

/**
 * Suggest up to N 5-ingredient picks from inventory that yield the best result
 * for a desired effect (or best hearts when effect is null).
 */
export function suggestCook(
  inventory: Inventory,
  data: GameData,
  desired: EffectId | null,
  limit = 5,
): CookedResult[] {
  const inv = byId(data);
  const entries = Object.entries(inventory).filter(([, q]) => q > 0);
  const results: CookedResult[] = [];

  // strategy 1: every cookable recipe card
  for (const r of cookableRecipes(data, inventory)) {
    if (desired && r.effect !== desired && r.effect !== null) continue;
    const picks = buildPicks(r, inventory, data);
    if (!picks) continue;
    results.push(
      simulateCook(
        Object.entries(picks).map(([id, qty]) => ({ id, qty })),
        data,
      ),
    );
  }

  // strategy 2: greedy best-effect combo — stack up to 5 same-effect items
  if (desired) {
    const same = entries
      .map(([id, q]) => ({ i: inv.get(id)!, q }))
      .filter((x) => x.i && x.i.effect === desired)
      .sort((a, b) => (b.i.potency ?? 1) - (a.i.potency ?? 1));
    if (same.length) {
      const picks: { id: string; qty: number }[] = [];
      let slots = 5;
      for (const { i, q } of same) {
        const takeN = Math.min(q, slots);
        if (takeN > 0) {
          picks.push({ id: i.id, qty: takeN });
          slots -= takeN;
        }
        if (!slots) break;
      }
      results.push(simulateCook(picks, data));
    }
  }

  // dedupe by name, sort by hearts then effect level, cap
  const seen = new Set<string>();
  return results
    .filter((r) => !seen.has(r.name.en) && seen.add(r.name.en))
    .sort((a, b) => b.effectLevel - a.effectLevel || b.hearts - a.hearts)
    .slice(0, limit);
}
