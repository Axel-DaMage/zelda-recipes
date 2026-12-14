import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Game, GameMapData, Ingredient, UnmappableKind } from "../types";
import { localize } from "../i18n/localize";
import { useDialog } from "./useDialog";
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
  ingredient,
  onClose,
}: {
  game: Game;
  ingredient: Ingredient | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const open = ingredient != null;
  const dialogRef = useDialog<HTMLDivElement>(open, onClose);
  const [mapData, setMapData] = useState<GameMapData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setMapData(null);
    setFailed(false);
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
  }, [open, game]);

  // Memoized so re-renders (language switch, state transitions) don't
  // rebuild the Leaflet map and reset the user's pan/zoom.
  const spots: MapSpot[] = useMemo(
    () =>
      !mapData || !ingredient
        ? []
        : ingredient.locations.flatMap((region) =>
            (mapData.regions[region] ?? []).map((point) => ({ region, point })),
          ),
    [mapData, ingredient],
  );

  if (!ingredient) return null;
  const name = localize(ingredient.name, i18n.language);

  const kind = mapData?.unmappable?.[ingredient.id]?.kind;
  // Ingredient.locations hold region names; mapdata.regions is keyed by the
  // same strings and lists representative points per region.

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="map-modal"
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
        <h3 className="map-modal-title" id="map-modal-title">
          {t("map.title", { name })}
        </h3>
        {!mapData ? (
          <p className="map-notice">
            {failed ? t("map.loadError") : t("app.loading")}
          </p>
        ) : kind ? (
          <p className="map-notice">{t(KIND_KEYS[kind] ?? "map.special")}</p>
        ) : spots.length > 0 ? (
          <>
            <Suspense
              fallback={
                <div className="map-container map-loading">
                  <p className="map-notice">{t("app.loading")}</p>
                </div>
              }
            >
              <MapView mapInfo={mapData.map} spots={spots} name={name} />
            </Suspense>
            <p className="map-disclaimer">{t("map.representative")}</p>
          </>
        ) : (
          <p className="map-notice">{t("map.special")}</p>
        )}
      </div>
    </div>
  );
}
