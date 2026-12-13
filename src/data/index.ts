import type { Game, GameData } from "../types";
import botwIngredients from "./botw/ingredients.json";
import botwRecipes from "./botw/recipes.json";
import totkIngredients from "./totk/ingredients.json";
import totkRecipes from "./totk/recipes.json";

export const gameData: Record<Game, GameData> = {
  botw: {
    ingredients: botwIngredients as GameData["ingredients"],
    recipes: botwRecipes as GameData["recipes"],
  },
  totk: {
    ingredients: totkIngredients as GameData["ingredients"],
    recipes: totkRecipes as GameData["recipes"],
  },
};
