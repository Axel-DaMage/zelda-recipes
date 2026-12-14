import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, GameMapData, Ingredient, UnmappableKind } from "../types";
import { localize } from "../i18n/localize";
import { useDialog } from "./useDialog";
import { ItemIcon } from "./Icon";
import type { MapSpot } from "./MapView";

// Leaflet + its CSS stay out of the main bundle: the view loads on demand,
// after this modal (itself a lazy chunk) has already painted.
const MapView = lazy(() => import("./MapView"));

// Per-game map payloads are fetched once and cached, like the game datasets.
const mapDataCache = new Map<Game, Promise<GameMapData>>();
const loadMapData = (game: Game): Promise<GameMapData> => {
  let pending = mapDataCache.get(game);
  if (!pending) {
    pending = import(`../data/${game}/mapdata.json`).then(
      (m) => m.default as GameMapData,
    );
    mapDataCache.set(game, pending);
  }
  return pending;
};

const KIND_KEYS: Record<UnmappableKind, string> = {
  "enemy-drop": "map.enemyDrop",
  "dragon-part": "map.dragonPart",
  "roaming-critter": "map.roamingCritter",
  "merchant-only": "map.merchantOnly",
  special: "map.special",
};

export default function MapModal({
  game,
  ingredients,
  onClose,
}: {
  game: Game;
  ingredients: Ingredient[];
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const dialogRef = useDialog<HTMLDivElement>(true, onClose);
  const [mapData, setMapData] = useState<GameMapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Ingredient | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const lang = i18n.language;

  useEffect(() => {
    let live = true;
    loadMapData(game)
      .then((d) => {
        if (live) setMapData(d);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [game]);

  const pick = (ing: Ingredient) => setSelected(ing);

  // Arrow-key navigation across the picker grid, same approach as the
  // inventory grid: Left/Right by one, Up/Down by a full row.
  const onGridKeyNav = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const grid = gridRef.current;
    if (!grid) return;
    const tiles = Array.from(
      grid.querySelectorAll<HTMLButtonElement>(".map-pick"),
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
    if (next >= 0 && next < tiles.length) tiles[next]?.focus();
  };

  const kind = selected ? mapData?.unmappable?.[selected.id]?.kind : undefined;

  // Memoized so re-renders (language switch, state transitions) don't
  // rebuild the Leaflet map and reset the user's pan/zoom.
  const spots: MapSpot[] = useMemo(
    () =>
      !mapData || !selected
        ? []
        : selected.locations.flatMap((region) =>
            (mapData.regions[region] ?? []).map((point) => ({ region, point })),
          ),
    [mapData, selected],
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="map-modal map-modal-full"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-modal-title"
        tabIndex={-1}
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="modal-close"
          onClick={onClose}
          aria-label={t("a11y.close")}
        >
          ×
        </button>
        <div className="map-modal-head">
          <h3 className="map-modal-title" id="map-modal-title">
            {selected
              ? t("map.title", { name: localize(selected.name, lang) })
              : t("map.explore")}
          </h3>
        </div>
        <div className="map-modal-body">
          <div
            className="map-picker"
            ref={gridRef}
            role="group"
            aria-label={t("map.explore")}
          >
            {ingredients.map((ing) => {
              const nm = localize(ing.name, lang);
              return (
                <button
                  key={ing.id}
                  type="button"
                  className={`map-pick ${selected?.id === ing.id ? "active" : ""}`}
                  aria-label={nm}
                  aria-pressed={selected?.id === ing.id}
                  title={nm}
                  onClick={() => pick(ing)}
                  onKeyDown={onGridKeyNav}
                >
                  <ItemIcon icon={ing.icon} game={game} alt="" thumb />
                  <span className="map-pick-name">{nm}</span>
                </button>
              );
            })}
          </div>
          <div className="map-stage">
            {!mapData ? (
              <p className="map-notice">
                {failed ? t("map.loadError") : t("app.loading")}
              </p>
            ) : !selected ? (
              <p className="map-notice">{t("map.selectPrompt")}</p>
            ) : kind ? (
              <p className="map-notice">
                {t(KIND_KEYS[kind] ?? "map.special")}
              </p>
            ) : spots.length > 0 ? (
              <>
                <Suspense
                  fallback={
                    <div className="map-container map-loading">
                      <p className="map-notice">{t("app.loading")}</p>
                    </div>
                  }
                >
                  <MapView
                    mapInfo={mapData.map}
                    spots={spots}
                    name={localize(selected.name, lang)}
                  />
                </Suspense>
                <p className="map-disclaimer">{t("map.representative")}</p>
              </>
            ) : (
              <p className="map-notice">{t("map.special")}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
