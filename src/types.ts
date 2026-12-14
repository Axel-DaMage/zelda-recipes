export type Game = "botw" | "totk";

export type IngredientCategory =
  | "fruit"
  | "vegetable"
  | "mushroom"
  | "meat"
  | "fish"
  | "seasoning"
  | "monster"
  | "critter"
  | "ore"
  | "dairy"
  | "other";

export type EffectId =
  | "none"
  | "hearty"
  | "enduring"
  | "energizing"
  | "hasty"
  | "spicy"
  | "chilly"
  | "electro"
  | "fireproof"
  | "tough"
  | "sneaky"
  | "mighty"
  | "sticky"
  | "bright"
  | "warding"
  | "gloomy"
  | "rapid"
  | "scorching"
  | "biting"
  | "stormy";

export interface LocalizedText {
  en: string;
  es?: string;
  fr?: string;
  de?: string;
  it?: string;
  ja?: string;
  pt?: string;
}

export interface Ingredient {
  /** stable slug, e.g. 'apple', 'hearty-durian' */
  id: string;
  name: LocalizedText;
  category: IngredientCategory;
  /** hearts restored when eaten raw */
  hearts: number;
  /** cooking effect it contributes, or null */
  effect: EffectId | null;
  /** potency points toward effect level (if known) */
  potency?: number;
  /** seconds of buff duration contributed */
  duration?: number;
  /** where to find it (English strings) */
  locations: string[];
  /** true if it can go in a cooking pot */
  cookable: boolean;
  /** is it a critter for elixirs */
  critter?: boolean;
  /** path under /icons/, e.g. 'botw/apple.webp' */
  icon?: string;
}

export interface RecipeRequirement {
  /** either an exact ingredient id… */
  ingredient?: string;
  /** …or a category any matching ingredient can fill */
  category?: IngredientCategory;
  /** or any member of this named group (e.g. 'any-fruit') */
  anyOf?: string[];
  qty: number;
  /** true when qty represents different material types (e.g. copious dishes) */
  distinct?: boolean;
  /** shared key when distinctness spans multiple requirement slots */
  distinctKey?: string;
}

export type CookMethod = "pot" | "fire" | "freeze" | "hot-spring";

export interface Recipe {
  id: string;
  /** in-game recipe book number if applicable (totk 1-228) */
  num?: number;
  name: LocalizedText;
  /** in-game flavor text */
  description?: LocalizedText;
  method: CookMethod;
  requirements: RecipeRequirement[];
  /** base hearts when cooked (rough / typical) */
  hearts?: number;
  effect: EffectId | null;
  icon?: string;
}

export interface GameData {
  ingredients: Ingredient[];
  recipes: Recipe[];
}
