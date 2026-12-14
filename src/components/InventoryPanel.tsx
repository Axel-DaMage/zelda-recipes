import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useTranslation } from "react-i18next";
import type { Game, Ingredient, IngredientCategory } from "../types";
import type { Inventory } from "../engine/cook";
import { localize } from "../i18n/localize";
import { ItemIcon } from "./Icon";

// The map (modal + Leaflet) is a lazy chunk: it only downloads when the
// user first asks to see an ingredient on the map.
const MapModal = lazy(() => import("./MapModal"));

const IngTile = memo(function IngTile({
  ing,
  qty,
  game,
  label,
  effectLabel,
  title,
  tileLabel,
  decreaseLabel,
  increaseLabel,
  mapLabel,
  onSet,
  onKeyNav,
  onShowMap,
}: {
  ing: Ingredient;
  qty: number;
  game: Game;
  label: string;
  effectLabel: string | null;
  title: string;
  tileLabel: string;
  decreaseLabel: string;
  increaseLabel: string;
  mapLabel: string;
  onSet: (id: string, qty: number) => void;
  onKeyNav: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onShowMap: (ing: Ingredient) => void;
}) {
  return (
    <div
      className={`ing-tile ${qty > 0 ? "owned" : ""}`}
      data-effect={ing.effect ?? undefined}
      title={title}
    >
      <button
        type="button"
        className="tile-btn"
        aria-label={tileLabel}
        onClick={() => onSet(ing.id, qty + 1)}
        onKeyDown={onKeyNav}
      >
        {qty > 0 && (
          <span className="qty" aria-hidden="true">
            ×{qty}
          </span>
        )}
        <ItemIcon icon={ing.icon} game={game} alt={label} />
        <div className="name">{label}</div>
        {ing.effect && <div className="eff">{effectLabel}</div>}
      </button>
      {/* Quick map action: a sibling button (never nested inside tile-btn),
          same pattern as the −/+ controls, so no interactive element wraps
          another. */}
      <button
        type="button"
        className="map-pin"
        aria-label={`${label} — ${mapLabel}`}
        title={mapLabel}
        onClick={() => onShowMap(ing)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M8 0a5.5 5.5 0 0 0-5.5 5.5c0 3.6 4.3 8.7 5.1 9.6a.6.6 0 0 0 .8 0c.8-.9 5.1-6 5.1-9.6A5.5 5.5 0 0 0 8 0zm0 7.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
        </svg>
      </button>
      <div className="ctrl">
        <button
          type="button"
          aria-label={decreaseLabel}
          onClick={() => onSet(ing.id, qty - 1)}
        >
          −
        </button>
        <button
          type="button"
          aria-label={increaseLabel}
          onClick={() => onSet(ing.id, qty + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
});

export function InventoryPanel({
  game,
  ingredients,
  inventory,
  onChange,
}: {
  game: Game;
  ingredients: Ingredient[];
  inventory: Inventory;
  onChange: (inv: Inventory) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<IngredientCategory | "all">("all");
  const [mapIng, setMapIng] = useState<Ingredient | null>(null);

  const lang = i18n.language;
  const name = (i: Ingredient) => localize(i.name, lang);

  const filtered = useMemo(() => {
    const name = (i: Ingredient) => localize(i.name, lang);
    const needle = q.trim().toLowerCase();
    return ingredients.filter(
      (i) =>
        (cat === "all" || i.category === cat) &&
        (!needle ||
          name(i).toLowerCase().includes(needle) ||
          i.name.en.toLowerCase().includes(needle)),
    );
  }, [ingredients, q, cat, lang]);

  const ownedCount = Object.values(inventory).filter((n) => n > 0).length;

  const invRef = useRef(inventory);
  invRef.current = inventory;
  const set = useCallback(
    (id: string, qty: number) => {
      const next = { ...invRef.current };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, 999);
      onChange(next);
    },
    [onChange],
  );

  const cats = [...new Set(ingredients.map((i) => i.category))];

  // Arrow-key navigation across the grid: Left/Right move by one tile,
  // Up/Down by a full row (columns are auto-fill, so derive the row size
  // from the first tile that wraps to a new line).
  const gridRef = useRef<HTMLDivElement>(null);
  const onTileKeyNav = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>) => {
      const grid = gridRef.current;
      if (!grid) return;
      const tiles = Array.from(
        grid.querySelectorAll<HTMLButtonElement>(".tile-btn"),
      );
      const idx = tiles.indexOf(e.currentTarget);
      if (idx < 0) return;
      let next = -1;
      if (e.key === "ArrowRight") next = idx + 1;
      else if (e.key === "ArrowLeft") next = idx - 1;
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const wrap = tiles.findIndex((tb) => tb.offsetTop > tiles[0].offsetTop);
        const cols = wrap === -1 ? tiles.length : wrap;
        next = idx + (e.key === "ArrowDown" ? cols : -cols);
      } else return;
      e.preventDefault();
      if (next >= 0 && next < tiles.length) tiles[next].focus();
    },
    [],
  );

  return (
    <section className="panel">
      <h2>
        {t("inventory.title")} ·{" "}
        {ownedCount > 0 && t("inventory.items", { count: ownedCount })}
      </h2>
      <div className="toolbar">
        <input
          type="search"
          placeholder={t("inventory.search")}
          aria-label={t("inventory.search")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          value={cat}
          aria-label={t("filters.category")}
          onChange={(e) => setCat(e.target.value as IngredientCategory | "all")}
        >
          <option value="all">{t("filters.allCategories")}</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {t(`category.${c}`)}
            </option>
          ))}
        </select>
        <button
          className="badge"
          onClick={() => {
            const next: Inventory = {};
            for (const ing of ingredients) next[ing.id] = 99;
            onChange(next);
          }}
        >
          {t("inventory.fillAll")}
        </button>
        {ownedCount > 0 && (
          <button className="badge" onClick={() => onChange({})}>
            {t("inventory.clear")}
          </button>
        )}
      </div>
      {filtered.length === 0 ? (
        <p className="empty-note">{t("inventory.empty")}</p>
      ) : (
        <div className="ingredient-grid" ref={gridRef}>
          {filtered.map((i) => (
            <IngTile
              key={i.id}
              ing={i}
              qty={inventory[i.id] ?? 0}
              game={game}
              label={name(i)}
              effectLabel={i.effect ? t(`effect.${i.effect}`) : null}
              title={
                i.locations.length
                  ? `${t("locations")}: ${i.locations.join(", ")}`
                  : name(i)
              }
              tileLabel={t("inventory.tileLabel", {
                name: name(i),
                count: inventory[i.id] ?? 0,
                effect: i.effect ? t(`effect.${i.effect}`) : t("effect.none"),
              })}
              decreaseLabel={t("inventory.decrease", { name: name(i) })}
              increaseLabel={t("inventory.increase", { name: name(i) })}
              mapLabel={t("map.open")}
              onSet={set}
              onKeyNav={onTileKeyNav}
              onShowMap={setMapIng}
            />
          ))}
        </div>
      )}
      {/* gated on mapIng so the lazy chunk is not fetched until first use */}
      {mapIng != null && (
        <Suspense
          fallback={
            <div className="modal-backdrop">
              <div className="map-modal-loading" aria-busy="true">
                {t("app.loading")}
              </div>
            </div>
          }
        >
          <MapModal
            game={game}
            ingredient={mapIng}
            onClose={() => setMapIng(null)}
          />
        </Suspense>
      )}
    </section>
  );
}
