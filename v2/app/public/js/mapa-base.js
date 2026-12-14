/* Mapa (Leaflet + OpenStreetMap), cargado solo cuando se necesita.
   Leaflet se sirve desde la propia app (/vendor/leaflet); de afuera solo
   vienen las imágenes del mapa (tile.openstreetmap.org), que no reciben
   ningún dato de gastos: solo la zona que se está mirando. */

let _leaflet = null;

export async function cargarLeaflet() {
  if (!document.querySelector('link[data-leaflet]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/vendor/leaflet/leaflet.css';
    link.dataset.leaflet = '1';
    document.head.append(link);
  }
  if (!_leaflet) _leaflet = await import('/vendor/leaflet/leaflet-src.esm.js');
  return _leaflet;
}

/** Lima, si todavía no hay nada que mostrar */
export const CENTRO_INICIAL = { lat: -12.0464, lng: -77.0428 };

/** Crea un mapa en `div`. opciones: { centro, zoom, interactivo } */
export async function crearMapa(div, { centro = CENTRO_INICIAL, zoom = 13, interactivo = true } = {}) {
  const L = await cargarLeaflet();
  const mapa = L.map(div, {
    zoomControl: false,
    attributionControl: true,
    dragging: interactivo, touchZoom: interactivo, scrollWheelZoom: interactivo, doubleClickZoom: interactivo,
    boxZoom: false, keyboard: interactivo,
  }).setView([centro.lat, centro.lng], zoom);
  mapa.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
    // OpenStreetMap pide saber desde qué sitio se usa (solo el dominio, sin la página)
    referrerPolicy: 'strict-origin-when-cross-origin',
    crossOrigin: false,
  }).addTo(mapa);
  // Dentro de hojas animadas el tamaño final llega después
  setTimeout(() => mapa.invalidateSize(), 350);
  return { L, mapa };
}

/** Enlace para abrir la ruta hasta un punto en Google Maps */
export const enlaceComoLlegar = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
