import {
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
  onSet,
  onKeyNav,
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
  onSet: (id: string, qty: number) => void;
  onKeyNav: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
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
              onSet={set}
              onKeyNav={onTileKeyNav}
            />
          ))}
        </div>
      )}
    </section>
  );
}
