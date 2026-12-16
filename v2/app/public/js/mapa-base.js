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

/** El país entero, si todavía no se sabe dónde abrir (nunca una ciudad cualquiera) */
export const CENTRO_INICIAL = { lat: -9.3, lng: -75 };
export const ZOOM_INICIAL = 5;

/** Crea un mapa en `div`. opciones: { centro, zoom, interactivo } */
export async function crearMapa(div, { centro = CENTRO_INICIAL, zoom = ZOOM_INICIAL, interactivo = true } = {}) {
  const L = await cargarLeaflet();
  const mapa = L.map(div, {
    zoomControl: false,
    zoomSnap: interactivo ? 1 : .5,   // un mapa quieto se ajusta mejor a lo que muestra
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

/** El pin de la app */
export const GOTA = `<span class="mg-gota"><svg width="34" height="40" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 27S3 17.6 3 11a9 9 0 0 1 18 0c0 6.6-9 16-9 16z" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="11" r="3.3" fill="#fff"/></svg></span>`;

/** Punto azul: dónde está el teléfono */
export function marcarAqui(L, mapa, p) {
  return L.marker([p.lat, p.lng], {
    icon: L.divIcon({ className: 'mg-pin-caja', html: '<span class="aqui-punto"></span>', iconSize: null }),
    interactive: false, keyboard: false, zIndexOffset: -100,
  }).addTo(mapa);
}

/** Enlace para abrir la ruta hasta un punto en Google Maps */
export const enlaceComoLlegar = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
