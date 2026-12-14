/* ============================================================
   Nombre y dirección de un punto del mapa (para "Estás aquí · Av. …")

   GET /api/direccion?lat=-12.1&lng=-77.03
       → { nombre: 'Plaza Vea' | '', direccion: 'Av. Los Álamos 123' | '' }

   Lo consulta el servidor a Nominatim (OpenStreetMap), no el celular:
   así la app no habla con terceros y se respeta su regla de uso
   (identificarse y no repetir consultas). Las respuestas se guardan en
   la caché de Cloudflare por punto redondeado (~10 m) durante 30 días.
   ============================================================ */

const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';
// Tipos que no son un "lugar" con nombre propio (calles, barrios…)
const NO_ES_CATEGORIA = new Set(['highway', 'place', 'boundary', 'landuse', 'railway']);
const NO_ES_LUGAR = new Set(['road', 'residential', 'house', 'suburb', 'neighbourhood', 'quarter', 'city', 'town', 'village', 'postcode', 'administrative']);

export async function direccion(url, json, ctx) {
  const lat = Number(url.searchParams.get('lat'));
  const lng = Number(url.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: 'Coordenadas inválidas' }, 400);
  }
  const r4 = n => n.toFixed(4);
  const clave = new Request(`https://cache.finanzas-ek.local/direccion/v2/${r4(lat)},${r4(lng)}`);
  const cache = caches.default;
  const guardada = await cache.match(clave);
  if (guardada) return json(await guardada.json());

  let datos = { nombre: '', direccion: '' };
  try {
    const q = `${NOMINATIM}?format=jsonv2&addressdetails=1&zoom=18&accept-language=es&lat=${r4(lat)}&lon=${r4(lng)}`;
    const res = await fetch(q, { headers: { 'User-Agent': 'FinanzasEK/1.0 (app familiar)', 'Accept': 'application/json' } });
    if (res.ok) {
      const d = await res.json();
      const a = d.address || {};
      const calle = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(' ');
      datos = {
        nombre: d.name && !NO_ES_CATEGORIA.has(d.category) && !NO_ES_LUGAR.has(d.type) && !NO_ES_LUGAR.has(d.addresstype)
          && !calle.startsWith(d.name) ? String(d.name).slice(0, 60) : '',
        direccion: String(calle || a.neighbourhood || a.suburb || a.city_district || '').slice(0, 120),
      };
      ctx.waitUntil(cache.put(clave, new Response(JSON.stringify(datos), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=2592000' },
      })));
    }
  } catch {
    // Sin dirección no pasa nada: la app muestra solo "Estás aquí"
  }
  return json(datos);
}
