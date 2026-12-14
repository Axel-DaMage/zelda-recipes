import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Ingredient | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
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

  // Ingredient picker: filter by localized or english name, cap the list so
  // it stays scannable; hidden once a selection is made unless the user
  // edits the search again.
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return ingredients
      .filter(
        (i) =>
          localize(i.name, lang).toLowerCase().includes(needle) ||
          i.name.en.toLowerCase().includes(needle),
      )
      .slice(0, 8);
  }, [ingredients, query, lang]);

  const pick = (ing: Ingredient) => {
    setSelected(ing);
    setQuery(localize(ing.name, lang));
    setPickerOpen(false);
    searchRef.current?.blur();
  };

  const kind = selected
    ? mapData?.unmappable?.[selected.id]?.kind
    : undefined;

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
          <div className="map-search">
            <input
              ref={searchRef}
              type="search"
              role="combobox"
              aria-expanded={pickerOpen && matches.length > 0}
              aria-controls="map-picker-list"
              aria-autocomplete="list"
              placeholder={t("map.search")}
              aria-label={t("map.search")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPickerOpen(true);
                if (selected) setSelected(null);
              }}
              onFocus={() => setPickerOpen(true)}
              onKeyDown={(e) => {
                if (
                  e.key === "ArrowDown" &&
                  pickerOpen &&
                  matches.length > 0
                ) {
                  e.preventDefault();
                  document
                    .querySelector<HTMLElement>("#map-picker-list button")
                    ?.focus();
                }
              }}
            />
            {pickerOpen && matches.length > 0 && (
              <ul
                id="map-picker-list"
                role="listbox"
                aria-label={t("map.search")}
              >
                {matches.map((ing, idx) => (
                  <li key={ing.id} role="none">
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected?.id === ing.id}
                      onClick={() => pick(ing)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          const next =
                            e.currentTarget.parentElement?.nextElementSibling?.querySelector<HTMLElement>(
                              "button",
                            );
                          next?.focus();
                        } else if (e.key === "ArrowUp") {
                          e.preventDefault();
                          if (idx === 0) searchRef.current?.focus();
                          else
                            e.currentTarget.parentElement?.previousElementSibling
                              ?.querySelector<HTMLElement>("button")
                              ?.focus();
                        } else if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(ing);
                        }
                      }}
                    >
                      <ItemIcon icon={ing.icon} game={game} alt="" />
                      {localize(ing.name, lang)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="map-modal-body">
          {!mapData ? (
            <p className="map-notice">
              {failed ? t("map.loadError") : t("app.loading")}
            </p>
          ) : !selected ? (
            <p className="map-notice">{t("map.selectPrompt")}</p>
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
  );
}
