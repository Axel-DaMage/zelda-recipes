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

/* ---- ingredient map data (src/data/{game}/mapdata.json) ---- */

/** why an ingredient cannot be pinned to fixed map locations */
export type UnmappableKind =
  | "enemy-drop"
  | "dragon-part"
  | "roaming-critter"
  | "merchant-only"
  | "special";

/** a representative spawn point in game coordinates (x east, z south, y up) */
export interface MapPoint {
  x: number;
  y: number;
  z: number;
  /** free-form description of the exact spot, e.g. 'Central Hyrule Field' */
  label: string;
  /** hidden/interior spot (well, cave, grotto, fountain…) — tagged in popup */
  secret?: boolean;
}

/** vertical map layer; TotK has all three, BotW only 'surface' */
export type MapLayerId = "surface" | "sky" | "depths";

export interface MapLayerInfo {
  /** image path under the site base, e.g. 'maps/totk-surface.webp' */
  image: string;
  /** source image dimensions in px */
  width: number;
  height: number;
}

/**
 * World bounds shared by every layer (all TotK layers cover the same x/z
 * extent — sky above, depths directly below — so one linear transform
 * serves all images) plus the per-layer imagery. 'surface' is mandatory.
 */
export interface GameMapInfo {
  /** game-coordinate range covered by every layer image */
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  layers: { surface: MapLayerInfo } & Partial<Record<MapLayerId, MapLayerInfo>>;
}

/** one named region and the layer its points render on */
export interface GameMapRegion {
  layer: MapLayerId;
  points: MapPoint[];
}

export interface GameMapData {
  version: number;
  map: GameMapInfo;
  /** region name (matches Ingredient.locations) → layer + representative points */
  regions: Record<string, GameMapRegion>;
  /** ingredient id → why it has no fixed map locations */
  unmappable?: Record<string, { kind: UnmappableKind }>;
}
