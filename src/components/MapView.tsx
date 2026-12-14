import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GameMapInfo, MapLayerId, MapPoint } from "../types";

export interface MapSpot {
  /** region name the point belongs to, e.g. 'Hyrule Field' */
  region: string;
  point: MapPoint;
}

interface LeafletCtx {
  map: L.Map;
  overlay: L.ImageOverlay;
  group: L.FeatureGroup;
}

/** game coordinates → integer string with explicit sign, e.g. -400 / +900 */
const fmtCoord = (v: number) => {
  const n = Math.round(v);
  return n < 0 ? `${n}` : `+${n}`;
};

/**
 * Game coords → Leaflet latlng on CRS.Simple. Every layer image is overlaid
 * on the same bounds [[0,0],[refH,refW]] (all layers share the world extent
 * and aspect, so the stretch is proportional). The contract transform is
 *   px = (x - xMin) * layerWidth  / (xMax - xMin)
 *   py = (z - zMin) * layerHeight / (zMax - zMin)
 * i.e. normalized fractions fx, fy of the image measured from the top-left;
 * CRS.Simple lat grows upward, so lat = refH * (1 - fy), lng = refW * fx.
 */
const toLatLng = (
  mapInfo: GameMapInfo,
  refW: number,
  refH: number,
  x: number,
  z: number,
): L.LatLngTuple => {
  // Degenerate bounds would divide by zero; verify-map enforces xMin < xMax
  // at the data level, this is cheap insurance for hand-edited JSON.
  if (!(mapInfo.xMax > mapInfo.xMin) || !(mapInfo.zMax > mapInfo.zMin))
    return [0, 0];
  const fx = (x - mapInfo.xMin) / (mapInfo.xMax - mapInfo.xMin);
  const fy = (z - mapInfo.zMin) / (mapInfo.zMax - mapInfo.zMin);
  return [refH * (1 - fy), fx * refW];
};

const layerImageUrl = (mapInfo: GameMapInfo, layer: MapLayerId): string => {
  const info = mapInfo.layers[layer] ?? mapInfo.layers.surface;
  return `${import.meta.env.BASE_URL}${info.image}`;
};

const popupNode = (
  spot: MapSpot,
  regionLabel: string,
  coordsLabel: string,
  secretLabel: string,
): HTMLElement => {
  const root = document.createElement("div");
  root.className = "map-popup";
  if (spot.point.label) {
    const label = document.createElement("div");
    label.className = "map-popup-label";
    label.textContent = spot.point.label;
    if (spot.point.secret) {
      const tag = document.createElement("span");
      tag.className = "map-popup-secret";
      tag.textContent = secretLabel;
      label.append(" ", tag);
    }
    root.append(label);
  }
  const region = document.createElement("div");
  region.className = "map-popup-region";
  region.textContent = `${regionLabel}: ${spot.region}`;
  const coords = document.createElement("div");
  coords.className = "map-popup-coords";
  coords.textContent = `${coordsLabel}: ${fmtCoord(spot.point.x)}, ${fmtCoord(spot.point.z)}`;
  root.append(region, coords);
  return root;
};

export default function MapView({
  mapInfo,
  layer,
  spots,
  name,
  fitToken,
}: {
  mapInfo: GameMapInfo;
  layer: MapLayerId;
  spots: MapSpot[];
  name: string;
  /** refit the view to the markers when this value changes (ingredient pick) */
  fitToken: unknown;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<LeafletCtx | null>(null);
  const fittedFor = useRef<unknown>(undefined);
  // Live values for the mount-once effect, so switching layer doesn't have
  // to rebuild the whole Leaflet map (would reset pan/zoom).
  const live = useRef({ mapInfo, layer });
  live.current = { mapInfo, layer };

  // The surface layer's pixel dimensions define the shared CRS.Simple space.
  const refW = mapInfo.layers.surface.width;
  const refH = mapInfo.layers.surface.height;

  // Mount: create the Leaflet map once per mapInfo (per game).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { mapInfo: mi, layer: lid } = live.current;

    const bounds = L.latLngBounds([
      [0, 0],
      [refH, refW],
    ]);
    const map = L.map(el, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 1,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      maxBounds: bounds.pad(0.1),
      maxBoundsViscosity: 0.6,
    });
    L.control
      .attribution({ position: "bottomright", prefix: false })
      .addAttribution("Map imagery © Nintendo · community map data")
      .addTo(map);
    const overlay = L.imageOverlay(layerImageUrl(mi, lid), bounds).addTo(map);
    // NOTE: the group must be added to the map BEFORE markers join it,
    // otherwise marker.getElement() is null and aria-labels are lost.
    const group = L.featureGroup().addTo(map);
    ctxRef.current = { map, overlay, group };

    // the container was just mounted inside the modal — re-measure once it
    // has its final layout so pan/zoom math starts from real dimensions
    const raf = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(raf);
      map.remove();
      ctxRef.current = null;
      fittedFor.current = undefined;
    };
  }, [mapInfo, refW, refH]);

  // Layer switch: swap only the background image — pan/zoom are preserved.
  useEffect(() => {
    ctxRef.current?.overlay.setUrl(layerImageUrl(mapInfo, layer));
  }, [mapInfo, layer]);

  // Marker set: rebuilt when the spots change; the view is refit to them
  // only when fitToken changes (new ingredient), never on a manual layer
  // switch within the same ingredient view.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;

    ctx.group.clearLayers();
    const icon = L.divIcon({ className: "map-marker", iconSize: [18, 18] });
    for (const spot of spots) {
      const { x, z } = spot.point;
      const ariaLabel = t("map.markerLabel", {
        name,
        region: spot.region,
        x: fmtCoord(x),
        z: fmtCoord(z),
      });
      const marker = L.marker(toLatLng(mapInfo, refW, refH, x, z), {
        icon,
        title: ariaLabel,
        keyboard: true,
      });
      marker.bindPopup(
        popupNode(spot, t("map.region"), t("map.coords"), t("map.secret")),
      );
      marker.addTo(ctx.group);
      // divIcons render as <div> (no alt attribute hook) — put the
      // accessible name on the focusable element Leaflet created.
      marker.getElement()?.setAttribute("aria-label", ariaLabel);
    }

    if (fittedFor.current !== fitToken) {
      fittedFor.current = fitToken;
      const groupBounds = ctx.group.getBounds();
      if (groupBounds.isValid()) {
        ctx.map.fitBounds(groupBounds.pad(0.25), { maxZoom: 1 });
      } else {
        ctx.map.fitBounds(
          L.latLngBounds([
            [0, 0],
            [refH, refW],
          ]),
        );
      }
    }
  }, [mapInfo, spots, name, t, fitToken, refW, refH]);

  return <div className="map-container" ref={ref} />;
}
