import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EffectId, Game, GameData, Recipe } from "../types";
import {
  buildPicks,
  cookableRecipes,
  simulateCook,
  suggestCook,
  brewElixirs,
  type Inventory,
  type CookedResult,
} from "../engine/cook";
import { Hearts } from "./Hearts";
import { RecipeModal, type RecipeDetail } from "./RecipeModal";
import { ItemIcon } from "./Icon";
import type { RecipeRequirement } from "../types";

const fmtDuration = (sec: number) => ({ m: Math.floor(sec / 60), s: sec % 60 });

function reqIconId(req: RecipeRequirement, data: GameData): string | null {
  if (req.ingredient) return req.ingredient;
  const pool =
    req.anyOf ??
    data.ingredients
      .filter((i) => i.category === req.category && i.cookable)
      .map((i) => i.id);
  return pool[0] ?? null;
}

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Carousel({
  children,
  resetKey,
}: {
  children: React.ReactNode;
  resetKey?: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    ref.current?.scrollBy({
      left: dir * 360,
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  useEffect(() => {
    ref.current?.scrollTo({ left: 0, behavior: "instant" as ScrollBehavior });
  }, [resetKey]);
  // Turn vertical mouse-wheel input into horizontal scrolling, but only while
  // the carousel can actually move in that direction — otherwise the gesture
  // chains through to the page as usual.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const atStart = el.scrollLeft <= 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return;
      e.preventDefault();
      el.scrollBy({
        left: e.deltaY,
        behavior: reducedMotion() ? "auto" : "smooth",
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  return (
    <div className="carousel-wrap">
      <button
        className="carousel-btn prev"
        onClick={() => scroll(-1)}
        aria-label={t("a11y.carouselPrev")}
      >
        ‹
      </button>
      <div className="carousel" ref={ref}>
        {children}
      </div>
      <button
        className="carousel-btn next"
        onClick={() => scroll(1)}
        aria-label={t("a11y.carouselNext")}
      >
        ›
      </button>
    </div>
  );
}

export function ResultsPanel({
  game,
  data,
  inventory,
  onQuickAdd,
}: {
  game: Game;
  data: GameData;
  inventory: Inventory;
  onQuickAdd: (picks: Inventory) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "es";
  const [effect, setEffect] = useState<EffectId | "all">("all");
  const [selected, setSelected] = useState<RecipeDetail | null>(null);
  const heroIcon = useMemo(() => {
    const pool =
      game === "totk"
        ? [
            "cookset.webp",
            "dubious-food.webp",
            "rock-hard-food.webp",
            "monster-cake.webp",
            "monster-curry.webp",
            "dark-curry.webp",
            "fairy-tonic.webp",
            "campfire-egg.webp",
            "hateno-cheese.webp",
            "cheesecake.webp",
            "steamed-mushrooms.webp",
            "elixir.webp",
          ]
        : [
            "meat-skewer.webp",
            "dubious-food.webp",
            "rock-hard-food.webp",
            "monster-cake.webp",
            "monster-curry.webp",
            "fairy.webp",
            "campfire-egg.webp",
            "baked-apple.webp",
            "curry-rice.webp",
            "steamed-mushrooms.webp",
            "fruitcake.webp",
            "elixir.webp",
          ];
    return pool[Math.floor(Math.random() * pool.length)];
  }, [game]);
  const byId = useMemo(
    () => new Map(data.ingredients.map((i) => [i.id, i])),
    [data],
  );

  const hasItems = Object.values(inventory).some((n) => n > 0);
  const desiredEffect: EffectId | null =
    effect === "all" || effect === "none" ? null : effect;
  const recipes = useMemo(
    () => cookableRecipes(data, inventory),
    [data, inventory],
  );

  // Recipe cards are not filtered by their static/base metadata. Each card is
  // instantiated with concrete inventory picks and simulated through the same
  // pot rules as freeform cooking. The resulting effect is the single source
  // of truth, so unrelated meals/elixirs cannot leak into an effect filter.
  const filtered = useMemo(() => {
    const entries: { recipe: Recipe; result: CookedResult | null }[] = [];
    for (const recipe of recipes) {
      if (recipe.method !== "pot") {
        const matches =
          effect === "all" ||
          recipe.effect === effect ||
          (effect === "none" && !recipe.effect);
        if (matches) entries.push({ recipe, result: null });
        continue;
      }

      const picks = buildPicks(recipe, inventory, data, desiredEffect);
      if (!picks) continue;
      const result = simulateCook(
        Object.entries(picks).map(([id, qty]) => ({ id, qty })),
        data,
      );
      // Elixirs are shown in their own section. Failed dishes are validated
      // by kind; normal meals must additionally best-match back to this exact
      // recipe, otherwise the picks actually produce a different dish.
      if (result.kind === "elixir") continue;
      const failureKind =
        recipe.id === "dubious-food"
          ? "dubious"
          : recipe.id === "rock-hard-food"
            ? "rock-hard"
            : null;
      if (failureKind) {
        if (result.kind !== failureKind) continue;
      } else if (result.kind !== "meal" || result.recipe?.id !== recipe.id) {
        continue;
      }

      const matches =
        effect === "all" ||
        result.effect === effect ||
        (effect === "none" && !result.effect);
      if (matches) entries.push({ recipe, result });
    }
    return entries;
  }, [recipes, inventory, data, desiredEffect, effect]);

  const suggestions = useMemo(
    () =>
      hasItems && effect !== "none"
        ? suggestCook(inventory, data, desiredEffect, 8)
        : [],
    [inventory, data, desiredEffect, effect, hasItems],
  );

  const elixirs = useMemo(
    () =>
      hasItems && effect !== "none"
        ? brewElixirs(inventory, data, desiredEffect, desiredEffect ? 8 : 12)
        : [],
    [inventory, data, desiredEffect, effect, hasItems],
  );

  const effectsInGame = [
    ...new Set(data.ingredients.map((i) => i.effect).filter(Boolean)),
  ] as EffectId[];

  const detailFor = (r: Recipe): RecipeDetail => ({
    title: r.name[lang] ?? r.name.en,
    icon: r.icon ?? byId.get(reqIconId(r.requirements[0], data) ?? "")?.icon,
    hearts: r.hearts,
    hearty: r.effect === "hearty",
    effect: r.effect,
    ...(r.method === "freeze" && r.effect === "chilly"
      ? { effectLevel: 1, duration: 60 }
      : {}),
    num: r.num,
    method: r.method,
    description: r.description?.[lang] ?? r.description?.en,
    ingredients: r.requirements.map((req) => {
      const id = reqIconId(req, data);
      const ing = id ? byId.get(id) : undefined;
      return {
        icon: ing?.icon,
        label: req.ingredient
          ? (ing?.name[lang] ?? ing?.name.en ?? req.ingredient)
          : req.anyOf
            ? req.anyOf
                .slice(0, 4)
                .map(
                  (x) => byId.get(x)?.name[lang] ?? byId.get(x)?.name.en ?? x,
                )
                .join(" / ")
            : t(`category.${req.category}`),
        qty: req.qty,
      };
    }),
  });

  const detailForEntry = (entry: {
    recipe: Recipe;
    result: CookedResult | null;
  }): RecipeDetail => {
    const { recipe, result } = entry;
    if (!result) return detailFor(recipe);
    return {
      title: result.name[lang] ?? result.name.en,
      icon:
        result.recipe?.icon ??
        byId.get(reqIconId(recipe.requirements[0], data) ?? "")?.icon,
      hearts: result.hearts,
      hearty: result.effect === "hearty",
      effect: result.effect,
      effectLevel: result.effectLevel,
      duration: result.duration,
      num: recipe.num,
      method: recipe.method,
      description: recipe.description?.[lang] ?? recipe.description?.en,
      ingredients: result.used.map((u) => ({
        icon: u.ingredient.icon,
        label: u.ingredient.name[lang] ?? u.ingredient.name.en,
        qty: u.qty,
      })),
    };
  };

  const chips = (r: Recipe) =>
    r.requirements.map((req, i) => {
      const id = reqIconId(req, data);
      const ing = id ? byId.get(id) : undefined;
      const label = req.ingredient
        ? (ing?.name[lang] ?? ing?.name.en ?? req.ingredient)
        : req.anyOf
          ? "Any: " +
            req.anyOf
              .slice(0, 3)
              .map((x) => byId.get(x)?.name.en ?? x)
              .join("/")
          : (t(`category.${req.category}`) as string);
      return (
        <span key={i} title={`${label}${req.qty > 1 ? ` ×${req.qty}` : ""}`}>
          <ItemIcon icon={ing?.icon} game={game} alt={label} />
        </span>
      );
    });

  return (
    <section className="panel">
      <h2>{t("results.title")}</h2>
      <div className="toolbar">
        <select
          value={effect}
          aria-label={t("filters.effect")}
          onChange={(e) => setEffect(e.target.value as EffectId | "all")}
        >
          <option value="all">{t("filters.allEffects")}</option>
          <option value="none">{t("effect.none")}</option>
          {effectsInGame.map((e) => (
            <option key={e} value={e}>
              {t(`effect.${e}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="scroll-area">
        {filtered.length === 0 && (
          <>
            <div className="empty-state">
              <div className="empty-hero">
                <ItemIcon icon={heroIcon} game={game} alt="cooking" />
              </div>
              <h3 className="empty-title">{t("results.emptyTitle")}</h3>
              <p className="empty-note">{t("results.nothing")}</p>
              <h3 className="section-title">{t("results.quickAdd")}</h3>
              <div className="quick-add">
                {(
                  [
                    "hearty",
                    "energizing",
                    "enduring",
                    "mighty",
                    "tough",
                    "hasty",
                    "sneaky",
                    "spicy",
                    "chilly",
                    "electro",
                    "gloomy",
                    "warding",
                    "rapid",
                    "scorching",
                    "biting",
                    "stormy",
                  ] as const
                ).map((eff) => {
                  const pool = data.ingredients.filter(
                    (i) => i.effect === eff && i.cookable,
                  );
                  if (!pool.length) return null;
                  return (
                    <button
                      key={eff}
                      className="badge"
                      onClick={() => {
                        const picks: Inventory = {};
                        const shuffled = [...pool]
                          .sort(() => Math.random() - 0.5)
                          .slice(0, 3);
                        for (const i of shuffled) picks[i.id] = 3;
                        onQuickAdd(picks);
                      }}
                    >
                      + {t(`effect.${eff}`)}
                    </button>
                  );
                })}
                <button
                  className="badge"
                  onClick={() => {
                    const pots = data.recipes.filter((r) => r.method === "pot");
                    const r = pots[Math.floor(Math.random() * pots.length)];
                    const unlimited: Inventory = {};
                    for (const i of data.ingredients)
                      if (i.cookable) unlimited[i.id] = 99;
                    const picks = buildPicks(r, unlimited, data);
                    if (picks) onQuickAdd(picks);
                  }}
                >
                  🎲 {t("results.random")}
                </button>
              </div>
            </div>
          </>
        )}

        {filtered.length > 0 && (
          <Carousel>
            {filtered.map((entry) => {
              const r = entry.recipe;
              const outcome = entry.result;
              const title = outcome
                ? (outcome.name[lang] ?? outcome.name.en)
                : (r.name[lang] ?? r.name.en);
              const shownEffect = outcome ? outcome.effect : r.effect;
              const shownHearts = outcome ? outcome.hearts : r.hearts;
              const shownEffectLevel = outcome
                ? outcome.effectLevel
                : r.method === "freeze" && r.effect === "chilly"
                  ? 1
                  : 0;
              const shownDuration = outcome
                ? outcome.duration
                : r.method === "freeze" && r.effect === "chilly"
                  ? 60
                  : 0;
              return (
                <button
                  type="button"
                  className="dish-card clickable"
                  key={r.id}
                  aria-label={t("results.openDetails", { name: title })}
                  onClick={() => setSelected(detailForEntry(entry))}
                >
                  <ItemIcon
                    icon={
                      r.icon ??
                      byId.get(reqIconId(r.requirements[0], data) ?? "")?.icon
                    }
                    game={game}
                    alt={title}
                  />
                  <h3>{title}</h3>
                  <div className="meta">
                    {shownHearts != null && shownHearts > 0 && (
                      <Hearts
                        value={shownHearts}
                        hearty={shownEffect === "hearty"}
                      />
                    )}
                    {shownEffect && (
                      <span className="badge">
                        {t(`effect.${shownEffect}`)}
                        {shownEffectLevel > 0
                          ? ` ${t("results.level", { level: shownEffectLevel })}`
                          : ""}
                      </span>
                    )}
                    {shownDuration > 0 && (
                      <span>
                        {t("results.duration", {
                          min: fmtDuration(shownDuration).m,
                          sec: fmtDuration(shownDuration).s,
                        })}
                      </span>
                    )}
                    {r.method !== "pot" && (
                      <span className="badge">{r.method}</span>
                    )}
                  </div>
                  <div className="ing-chips">
                    {outcome
                      ? outcome.used.map((u, j) => (
                          <span
                            key={j}
                            title={`${u.ingredient.name[lang] ?? u.ingredient.name.en} ×${u.qty}`}
                          >
                            <ItemIcon
                              icon={u.ingredient.icon}
                              game={game}
                              alt={u.ingredient.name.en}
                            />
                          </span>
                        ))
                      : chips(r)}
                  </div>
                </button>
              );
            })}
          </Carousel>
        )}

        {hasItems && filtered.length === 0 && (
          <p className="empty-note">{t("results.tryOther")}</p>
        )}

        {elixirs.length > 0 && (
          <>
            <h3 className="section-title">{t("results.elixirs")}</h3>
            <Carousel>
              {elixirs.map((result, i) => (
                <button
                  type="button"
                  className="dish-card clickable"
                  key={`e${i}`}
                  aria-label={t("results.openDetails", {
                    name: result.name[lang] ?? result.name.en,
                  })}
                  onClick={() =>
                    setSelected({
                      title: result.name[lang] ?? result.name.en,
                      icon: "elixir.webp",
                      hearts: result.hearts > 0 ? result.hearts : undefined,
                      hearty: result.effect === "hearty",
                      effect: result.effect,
                      effectLevel: result.effectLevel,
                      duration: result.duration,
                      description:
                        result.recipe?.description?.[lang] ??
                        result.recipe?.description?.en,
                      ingredients: result.used.map((u) => ({
                        icon: u.ingredient.icon,
                        label: u.ingredient.name[lang] ?? u.ingredient.name.en,
                        qty: u.qty,
                      })),
                    })
                  }
                >
                  <ItemIcon
                    icon="elixir.webp"
                    game={game}
                    alt={result.name.en}
                  />
                  <h3>{result.name[lang] ?? result.name.en}</h3>
                  <div className="meta">
                    {result.hearts > 0 && <Hearts value={result.hearts} />}
                    {result.effect && (
                      <span className="badge">
                        {t(`effect.${result.effect}`)}
                        {result.effectLevel > 0
                          ? ` ${t("results.level", { level: result.effectLevel })}`
                          : ""}
                      </span>
                    )}
                    {result.duration > 0 && (
                      <span>
                        {t("results.duration", {
                          min: fmtDuration(result.duration).m,
                          sec: fmtDuration(result.duration).s,
                        })}
                      </span>
                    )}
                  </div>
                  <div className="ing-chips">
                    {result.used.map((u, j) => (
                      <span
                        key={j}
                        title={`${u.ingredient.name[lang] ?? u.ingredient.name.en} ×${u.qty}`}
                      >
                        <ItemIcon
                          icon={u.ingredient.icon}
                          game={game}
                          alt={u.ingredient.name.en}
                        />
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </Carousel>
          </>
        )}

        {suggestions.length > 0 && (
          <>
            <h3 className="section-title">{t("results.suggestions")}</h3>
            <p
              className="empty-note"
              style={{ padding: 0, margin: "0 0 0.3rem" }}
            >
              {t("results.suggestionHint")}
            </p>
            <Carousel>
              {suggestions.map((s, i) => (
                <button
                  type="button"
                  className="dish-card clickable"
                  key={`s${i}`}
                  aria-label={t("results.openDetails", {
                    name: s.name[lang] ?? s.name.en,
                  })}
                  onClick={() =>
                    setSelected({
                      title: s.name[lang] ?? s.name.en,
                      icon: s.recipe?.icon ?? s.used[0]?.ingredient.icon,
                      hearts: s.hearts,
                      hearty: s.effect === "hearty",
                      effect: s.effect,
                      effectLevel: s.effectLevel,
                      duration: s.duration,
                      ingredients: s.used.map((u) => ({
                        icon: u.ingredient.icon,
                        label: u.ingredient.name[lang] ?? u.ingredient.name.en,
                        qty: u.qty,
                      })),
                    })
                  }
                >
                  <ItemIcon
                    icon={s.recipe?.icon ?? s.used[0]?.ingredient.icon}
                    game={game}
                    alt={s.name.en}
                  />
                  <h3>{s.name[lang] ?? s.name.en}</h3>
                  <div className="meta">
                    <Hearts value={s.hearts} hearty={s.effect === "hearty"} />
                    {s.effect && (
                      <span className="badge">
                        {t(`effect.${s.effect}`)}
                        {s.effectLevel > 0
                          ? ` ${t("results.level", { level: s.effectLevel })}`
                          : ""}
                      </span>
                    )}
                    {s.duration > 0 && (
                      <span>
                        {t("results.duration", {
                          min: fmtDuration(s.duration).m,
                          sec: fmtDuration(s.duration).s,
                        })}
                      </span>
                    )}
                  </div>
                  <div className="ing-chips">
                    {s.used.map((u, j) => (
                      <span
                        key={j}
                        title={`${u.ingredient.name[lang] ?? u.ingredient.name.en} ×${u.qty}`}
                      >
                        <ItemIcon
                          icon={u.ingredient.icon}
                          game={game}
                          alt={u.ingredient.name.en}
                        />
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </Carousel>
          </>
        )}
      </div>
      <RecipeModal
        game={game}
        detail={selected}
        onClose={() => setSelected(null)}
      />
    </section>
  );
}
