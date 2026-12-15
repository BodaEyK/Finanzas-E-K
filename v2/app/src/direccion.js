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

/* ============================================================
   Buscar un lugar por nombre o dirección

   GET /api/buscar-lugar?q=mercado[&lat=-12.1&lng=-77.03]
       → { resultados: [{ nombre, direccion, lat, lng }] }
   nombre va vacío si es una calle o dirección, no un negocio.

   Con lat/lng busca primero alrededor (~25 km) y, si no hay nada, en
   todo el país. Solo se busca cuando la persona toca Buscar: la regla
   de Nominatim prohíbe autocompletar y pide máximo 1 consulta por
   segundo. El punto se redondea a ~1 km antes de enviarlo.
   ============================================================ */
const BUSCAR = 'https://nominatim.openstreetmap.org/search';
const CERCA = 0.25;   // grados (~25 km)

export async function buscarLugar(url, json, ctx) {
  const q = (url.searchParams.get('q') || '').trim().replace(/\s+/g, ' ');
  if (q.length < 2 || q.length > 80) return json({ error: 'Escribe entre 2 y 80 letras' }, 400);
  const tiene = url.searchParams.has('lat') && url.searchParams.has('lng');
  const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
  if (tiene && (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
    return json({ error: 'Coordenadas inválidas' }, 400);
  }
  const cerca = tiene ? { lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) } : null;

  const clave = new Request(`https://cache.finanzas-ek.local/buscar/v2/${encodeURIComponent(q.toLowerCase())}/${cerca ? `${cerca.lat},${cerca.lng}` : 'pais'}`);
  const cache = caches.default;
  const guardada = await cache.match(clave);
  if (guardada) return json(await guardada.json());

  try {
    let lista = cerca ? await consultar(q, cerca) : await consultar(q, null);
    if (cerca && !lista.length) {
      await new Promise(r => setTimeout(r, 1100));
      lista = await consultar(q, null);
    }
    const datos = { resultados: lista };
    ctx.waitUntil(cache.put(clave, new Response(JSON.stringify(datos), {
      // "No encontrado" se recuerda poco: alguien puede agregarlo al mapa
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${lista.length ? 604800 : 3600}` },
    })));
    return json(datos);
  } catch {
    return json({ error: 'El buscador del mapa no responde. Inténtalo en un momento.' }, 502);
  }
}

async function consultar(q, cerca) {
  const p = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '10', countrycodes: 'pe', 'accept-language': 'es', q });
  if (cerca) {
    p.set('viewbox', [cerca.lng - CERCA, cerca.lat + CERCA, cerca.lng + CERCA, cerca.lat - CERCA].map(n => n.toFixed(2)).join(','));
    p.set('bounded', '1');
  }
  const res = await fetch(`${BUSCAR}?${p}`, {
    headers: { 'User-Agent': 'FinanzasEK/1.0 (app familiar)', 'Accept': 'application/json' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('nominatim ' + res.status);
  const vistos = new Set();
  const lista = [];
  for (const d of await res.json()) {
    const la = Number(d.lat), lo = Number(d.lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
    const a = d.address || {};
    const calle = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(' ');
    const zona = a.city_district || a.suburb || a.town || a.village || a.city || a.county || a.state || '';
    const ciudad = a.city || a.town || a.province || a.region || a.state || '';
    // Un mercado puede venir como "terreno" (landuse) con nombre: al buscar sí cuenta
    const esLugar = d.name && (d.category === 'landuse' || !NO_ES_CATEGORIA.has(d.category)) && !NO_ES_LUGAR.has(d.type) && !NO_ES_LUGAR.has(d.addresstype);
    const partes = [...new Set([calle || (esLugar ? '' : d.name), zona, ciudad].filter(Boolean))];
    const f = {
      nombre: esLugar ? String(d.name).slice(0, 60) : '',
      direccion: partes.join(', ').slice(0, 120),
      lat: Math.round(la * 1e6) / 1e6, lng: Math.round(lo * 1e6) / 1e6,
    };
    if (!f.nombre && !f.direccion) continue;
    // El mismo sitio suele venir dos veces (edificio y punto)
    const k = `${(f.nombre || f.direccion).toLowerCase()}|${la.toFixed(3)}|${lo.toFixed(3)}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    lista.push(f);
  }
  return lista.slice(0, 8);
}
