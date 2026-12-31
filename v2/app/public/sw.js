/* ============================================================
   Service worker: la app abre sin señal.
   - Los archivos de la app se guardan al instalar (lista ARCHIVOS).
   - Se sirven desde la caché (rápido) y la versión nueva se instala
     en segundo plano; la app avisa "Hay una versión nueva".
   - La app le pregunta su versión con el mensaje 'version'.
   - /api/* nunca se guarda: los datos viven en IndexedDB.
   VERSION y FECHA las actualiza scripts/version.mjs antes de cada publicación.
   NOVEDADES se escribe a mano: qué trae esta versión, en una frase corta sin punto final.
   ============================================================ */

const VERSION = 'ed89e93c2d';
const FECHA = '2026-12-31';
const NOVEDADES = 'Elige de dónde vienes al pagar un pasaje y cambia el precio cuando costó distinto';
const CACHE = `finanzas-ek-${VERSION}`;
const ARCHIVOS = [
  '/',
  '/manifest.webmanifest',
  '/css/app.css',
  '/img/icon-192.png',
  '/img/icon-512.png',
  '/js/main.js',
  '/js/constancia.js',
  '/js/compartir.js',
  '/js/vistas/constancia.js',
  '/js/vistas/origen-viaje.js',
  '/js/api.js',
  '/js/calculos.js',
  '/js/negocio.js',
  '/js/momento.js',
  '/js/vistas/negocio-cuadre.js',
  '/js/categorias.js',
  '/js/db.js',
  '/js/estado.js',
  '/js/formato.js',
  '/js/iconos.js',
  '/js/tema.js',
  '/js/sync.js',
  '/js/ui.js', '/js/version.js',
  '/js/excel.js',
  '/js/exportar.js',
  '/js/vistas/boleta.js', '/js/vistas/adjuntar.js', '/js/vistas/cuadre.js', '/js/cuadre.js',
  '/js/vistas/entrar.js',
  '/js/vistas/escanear.js',
  '/js/vistas/producto.js',
  '/js/vistas/productos.js',
  '/js/vistas/negocios.js',
  '/js/vistas/negocio-ver.js',
  '/js/vistas/venta.js', '/js/vistas/negocio-comun.js', '/js/vistas/negocio-clientes.js', '/js/vistas/negocio-catalogo.js', '/js/vistas/negocio-casa.js',
  '/js/vistas/negocio-caja.js', '/js/vistas/negocio-excel.js', '/js/exportar-negocio.js', '/js/cobro.js', '/js/vistas/negocio-cobro.js', '/js/reportes.js', '/js/android.js', '/js/lugares.js', '/js/lugar-acciones.js', '/js/ubicacion.js', '/js/mapa-base.js', '/js/vistas/mapa.js', '/js/vistas/gasto.js', '/js/vistas/lugares-antes.js', '/js/vistas/pago-rapido.js', '/js/rutas.js', '/js/vistas/rutas.js', '/js/vistas/viaje-campo.js', '/js/vistas/lugar-campo.js', '/js/vistas/lugar-mapa.js', '/js/vistas/lugar-editar.js', '/vendor/leaflet/leaflet-src.esm.js', '/vendor/leaflet/leaflet.css', '/js/vistas/negocio-reportes.js', '/js/vistas/negocio-importar.js',
  '/js/vistas/revision.js', '/js/boletas.js', '/js/vistas/negocio-boleta.js', '/js/vistas/evento-campo.js',
  '/js/vistas/eventos.js',
  '/js/tarjeta.js', '/js/vistas/tarjeta.js', '/js/vistas/pago-campo.js',
  '/js/cuentas.js', '/js/avisos-pago.js', '/js/revisar.js', '/js/vistas/cuentas.js', '/js/personas.js', '/js/vistas/persona.js', '/js/vistas/negocio-cobrar.js', '/js/vistas/vincular.js', '/js/vistas/plastico.js', '/js/vistas/por-revisar.js',
  '/js/vistas/inicio.js',
  '/js/vistas/movimientos.js',
  '/js/vistas/presupuesto.js',
  '/js/vistas/registro.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('message', e => {
  if (e.data === 'activar') self.skipWaiting();
  if (e.data === 'version') e.ports[0]?.postMessage({ version: VERSION, fecha: FECHA, novedades: NOVEDADES });
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('finanzas-ek-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Navegación (abrir la app o cualquier #/ruta): siempre la página guardada.
  // Una respuesta que vino de una redirección no se puede usar para navegar,
  // así que se copia en una respuesta nueva.
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('/').then(r => r || fetch('/')).then(limpiar));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});

function limpiar(res) {
  if (!res || !res.redirected) return res;
  return res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers }));
}
