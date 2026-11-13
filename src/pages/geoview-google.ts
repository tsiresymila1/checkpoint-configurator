// The Google map: the base map shows Google's own places (restaurants, shops, hotels...), and a click on
// one opens Google's own card. CRM addresses are drawn on top, like on the OpenStreetMap map. The key is
// public by nature in the browser: it must be restricted to this app's HTTP referrers in Google Cloud.
import { escapeHtml, recordLabel, type Engine, type EngineEvents } from "./geoview-engine";

// Google's script has no bundled types here: only what is used below.
/* eslint-disable @typescript-eslint/no-explicit-any */
type G = any;
const win = window as unknown as Record<string, any>;
let loading: Promise<G> | null = null;

const KEY_PROBLEM =
  "Google Maps refused the key. Check that billing is on, that the Maps JavaScript API is enabled and that the key allows this site's address. You can switch back to OpenStreetMap.";

function load(key: string): Promise<G> {
  if (win.google?.maps?.importLibrary) return Promise.resolve(win.google);
  loading ??= new Promise((resolve, reject) => {
    win.__gvGoogleReady = () => resolve(win.google);
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__gvGoogleReady`;
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("Google Maps could not be loaded. You can switch back to OpenStreetMap."));
    };
    document.head.appendChild(script);
  });
  return loading;
}

// A dark map for the dark theme (Google's classic "night" style, trimmed).
const NIGHT = [
  { elementType: "geometry", stylers: [{ color: "#1d2a30" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9fb2ba" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1d2a30" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#3d525c" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#24363e" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#1d3b35" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2f424b" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1d2a30" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3f5a66" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#2a3b43" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0f1b20" }] },
];

export async function createGoogleEngine(
  node: HTMLElement,
  key: string,
  dark: boolean,
  events: EngineEvents,
): Promise<Engine> {
  win.gm_authFailure = () => events.error(KEY_PROBLEM);
  const google = await load(key);
  const { Map } = await google.maps.importLibrary("maps");
  await google.maps.importLibrary("marker");
  const map = new Map(node, {
    center: { lat: 30, lng: -30 },
    zoom: 2,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    gestureHandling: "greedy",
    zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
    styles: dark ? NIGHT : null,
  });
  const markers: G[] = [];
  let searched: G = null;
  const hover = new google.maps.InfoWindow({ disableAutoPan: true, headerDisabled: true });
  const dot = (fill: string, scale: number) => ({
    path: google.maps.SymbolPath.CIRCLE,
    scale,
    fillColor: fill,
    fillOpacity: 0.95,
    strokeColor: "#ffffff",
    strokeWeight: 2,
  });

  return {
    destroy() {
      for (const marker of markers) marker.setMap(null);
      searched?.setMap(null);
      hover.close();
      google.maps.event.clearInstanceListeners(map);
      node.replaceChildren();
    },
    clearRecords() {
      for (const marker of markers.splice(0)) marker.setMap(null);
      hover.close();
    },
    addRecord(record, at) {
      const marker = new google.maps.Marker({
        map,
        position: at,
        icon: dot("#168078", 8),
        zIndex: 5,
      });
      marker.addListener("mouseover", () => {
        marker.setIcon(dot("#0e5d57", 10));
        hover.setContent(`<div class="geoview-gtip">${recordLabel(record)}</div>`);
        hover.open({ map, anchor: marker });
      });
      marker.addListener("mouseout", () => {
        marker.setIcon(dot("#168078", 8));
        hover.close();
      });
      marker.addListener("click", () => {
        hover.close();
        events.selectRecord(record, at);
      });
      markers.push(marker);
    },
    fit(points) {
      const bounds = new google.maps.LatLngBounds();
      for (const [lat, lng] of points) bounds.extend({ lat, lng });
      map.fitBounds(bounds, 60);
      google.maps.event.addListenerOnce(map, "idle", () => {
        if ((map.getZoom() ?? 0) > 13) map.setZoom(13);
      });
    },
    showPlace(hit) {
      searched?.setMap(null);
      searched = new google.maps.Marker({
        map,
        position: { lat: hit.lat, lng: hit.lng },
        icon: dot("#2a78d6", 9),
        zIndex: 6,
      });
      const info = new google.maps.InfoWindow({ content: `<div class="geoview-gtip">${escapeHtml(hit.label)}</div>` });
      info.open({ map, anchor: searched });
      map.panTo({ lat: hit.lat, lng: hit.lng });
      map.setZoom(Math.max(map.getZoom() ?? 2, 12));
    },
    setCategory() {
      // Google already draws its own places: the OpenStreetMap categories do not apply.
    },
    setDark(on) {
      map.setOptions({ styles: on ? NIGHT : null });
    },
  };
}
