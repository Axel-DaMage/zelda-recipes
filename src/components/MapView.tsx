import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GameMapInfo, MapPoint } from "../types";

export interface MapSpot {
  /** region name the point belongs to, e.g. 'Hyrule Field' */
  region: string;
  point: MapPoint;
}

/** game coordinates → integer string with explicit sign, e.g. -400 / +900 */
const fmtCoord = (v: number) => {
  const n = Math.round(v);
  return n < 0 ? `${n}` : `+${n}`;
};

/**
 * Game coords → Leaflet latlng on CRS.Simple. The image is overlaid on
 * bounds [[0,0],[height,width]] whose lat axis grows upward (north), while
 * the contract transform produces px/py measured from the top-left corner:
 *   px = (x - xMin) * width / (xMax - xMin)
 *   py = (z - zMin) * height / (zMax - zMin)
 * so lat = height - py, lng = px.
 */
const toLatLng = (map: GameMapInfo, x: number, z: number): L.LatLngTuple => {
  // Degenerate bounds would divide by zero; verify-map enforces xMin < xMax
  // at the data level, this is cheap insurance for hand-edited JSON.
  if (!(map.xMax > map.xMin) || !(map.zMax > map.zMin)) return [0, 0];
  const px = ((x - map.xMin) * map.width) / (map.xMax - map.xMin);
  const py = ((z - map.zMin) * map.height) / (map.zMax - map.zMin);
  return [map.height - py, px];
};

const popupNode = (
  spot: MapSpot,
  regionLabel: string,
  coordsLabel: string,
): HTMLElement => {
  const root = document.createElement("div");
  root.className = "map-popup";
  if (spot.point.label) {
    const label = document.createElement("div");
    label.className = "map-popup-label";
    label.textContent = spot.point.label;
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
  spots,
  name,
}: {
  mapInfo: GameMapInfo;
  spots: MapSpot[];
  name: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const bounds = L.latLngBounds([
      [0, 0],
      [mapInfo.height, mapInfo.width],
    ]);
    const map = L.map(el, {
      crs: L.CRS.Simple,
      minZoom: -4,
      maxZoom: 4,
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
    L.imageOverlay(`${import.meta.env.BASE_URL}${mapInfo.image}`, bounds).addTo(
      map,
    );

    const icon = L.divIcon({ className: "map-marker", iconSize: [14, 14] });
    // NOTE: the group must be added to the map BEFORE markers join it,
    // otherwise marker.getElement() is null and aria-labels are lost.
    const group = L.featureGroup().addTo(map);
    for (const spot of spots) {
      const { x, z } = spot.point;
      const ariaLabel = t("map.markerLabel", {
        name,
        region: spot.region,
        x: fmtCoord(x),
        z: fmtCoord(z),
      });
      const marker = L.marker(toLatLng(mapInfo, x, z), {
        icon,
        title: ariaLabel,
        keyboard: true,
      });
      marker.bindPopup(popupNode(spot, t("map.region"), t("map.coords")));
      marker.addTo(group);
      // divIcons render as <div> (no alt attribute hook) — put the
      // accessible name on the focusable element Leaflet created.
      marker.getElement()?.setAttribute("aria-label", ariaLabel);
    }

    const groupBounds = group.getBounds();
    if (groupBounds.isValid()) {
      map.fitBounds(groupBounds.pad(0.25), { maxZoom: 1 });
    } else {
      map.fitBounds(bounds);
    }

    // the container was just mounted inside the modal — re-measure once it
    // has its final layout so pan/zoom math starts from real dimensions
    const raf = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(raf);
      map.remove();
    };
  }, [mapInfo, spots, name, t]);

  return <div className="map-container" ref={ref} />;
}
