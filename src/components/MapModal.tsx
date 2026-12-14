import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  Game,
  GameMapData,
  Ingredient,
  MapLayerId,
  UnmappableKind,
} from "../types";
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

// canonical display/precedence order for the layer switcher
const LAYER_ORDER: MapLayerId[] = ["surface", "sky", "depths"];

/** number of anchor points an ingredient has on one layer */
const pointsOnLayer = (
  data: GameMapData,
  ing: Ingredient,
  lid: MapLayerId,
): number =>
  ing.locations.reduce(
    (n, r) =>
      data.regions[r]?.layer === lid ? n + data.regions[r].points.length : n,
    0,
  );

/** total anchor points across all layers */
const totalPoints = (data: GameMapData, ing: Ingredient): number =>
  ing.locations.reduce((n, r) => n + (data.regions[r]?.points.length ?? 0), 0);

/** layer holding the most of the ingredient's points (first non-empty on ties) */
const bestLayerFor = (data: GameMapData, ing: Ingredient): MapLayerId => {
  let best: MapLayerId = "surface";
  let bestN = 0;
  for (const lid of LAYER_ORDER) {
    const n = pointsOnLayer(data, ing, lid);
    if (n > bestN) {
      bestN = n;
      best = lid;
    }
  }
  return best;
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
  const [layer, setLayer] = useState<MapLayerId>("surface");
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

  // Layers the game actually ships imagery for (BotW: surface only).
  const availableLayers = useMemo<MapLayerId[]>(
    () =>
      mapData
        ? LAYER_ORDER.filter((lid) => mapData.map.layers[lid])
        : ["surface"],
    [mapData],
  );

  const pick = (ing: Ingredient) => {
    setSelected(ing);
    // auto-open on the layer holding the most of its points so a sky or
    // depths ingredient doesn't land on an empty surface map
    if (mapData) setLayer(bestLayerFor(mapData, ing));
  };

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
  // rebuild the Leaflet map and reset the user's pan/zoom. Only the active
  // layer's region points become markers.
  const spots: MapSpot[] = useMemo(() => {
    if (!mapData || !selected) return [];
    const byRegion = selected.locations.flatMap((region) => {
      const reg = mapData.regions[region];
      if (!reg || reg.layer !== layer) return [];
      return [reg.points.map((point) => ({ region, point }))];
    });
    // cap at 10 pins, round-robin across regions so every region keeps
    // representation instead of truncating the tail regions
    const out: MapSpot[] = [];
    for (let i = 0; out.length < 10; i++) {
      const before = out.length;
      for (const list of byRegion) if (i < list.length) out.push(list[i]);
      if (out.length === before) break;
    }
    return out.slice(0, 10);
  }, [mapData, selected, layer]);

  const allSpots = useMemo(
    () => (mapData && selected ? totalPoints(mapData, selected) : 0),
    [mapData, selected],
  );

  // Arrow-key navigation for the layer switcher (segmented control idiom).
  const onLayerKeyNav = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const btns = Array.from(
      e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        ".map-layer-btn",
      ) ?? [],
    );
    const idx = btns.indexOf(e.currentTarget);
    const next = idx + (e.key === "ArrowRight" ? 1 : -1);
    if (next < 0 || next >= btns.length) return;
    e.preventDefault();
    btns[next]?.focus();
  };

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
            ) : !selected || kind ? (
              <>
                <img
                  className="map-empty-bg"
                  src={`${import.meta.env.BASE_URL}${mapData.map.layers.surface.image}`}
                  alt=""
                  aria-hidden="true"
                />
                <div className="map-empty-mark" aria-hidden="true">
                  ?
                </div>
                {!selected ? (
                  <p className="map-notice">{t("map.selectPrompt")}</p>
                ) : (
                  <p className="visually-hidden">
                    {t(kind ? (KIND_KEYS[kind] ?? "map.special") : "map.special")}
                  </p>
                )}
              </>
            ) : allSpots > 0 ? (
              <>
                <div className="map-view-wrap">
                  <Suspense
                    fallback={
                      <div className="map-container map-loading">
                        <p className="map-notice">{t("app.loading")}</p>
                      </div>
                    }
                  >
                    <MapView
                      mapInfo={mapData.map}
                      layer={layer}
                      spots={spots}
                      name={localize(selected.name, lang)}
                      fitToken={selected.id}
                    />
                  </Suspense>
                  {availableLayers.length > 1 && (
                    <div
                      className="map-layers"
                      role="group"
                      aria-label={t("map.layers")}
                    >
                      {availableLayers.map((lid) => (
                        <button
                          key={lid}
                          type="button"
                          className={`map-layer-btn ${layer === lid ? "active" : ""}`}
                          aria-pressed={layer === lid}
                          onClick={() => setLayer(lid)}
                          onKeyDown={onLayerKeyNav}
                        >
                          {t(`map.${lid}`)}
                        </button>
                      ))}
                    </div>
                  )}
                  {spots.length === 0 && (
                    <p className="map-layer-hint">{t("map.noPointsHere")}</p>
                  )}
                </div>
              </>
            ) : (
              <>
                <img
                  className="map-empty-bg"
                  src={`${import.meta.env.BASE_URL}${mapData.map.layers.surface.image}`}
                  alt=""
                  aria-hidden="true"
                />
                <div className="map-empty-mark" aria-hidden="true">
                  ?
                </div>
                <p className="visually-hidden">{t("map.special")}</p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
