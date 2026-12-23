/* ============================================================
   Boletas: código de barras, unidades por paquete y cómo cada producto
   leído se convierte en una compra del negocio. Solo cálculos, sin pantalla
   (el servidor también usa codigoValido).
   ============================================================ */

/** ¿Es un código de barras (EAN/UPC) bien leído? El último dígito comprueba a los demás. */
export function codigoValido(c) {
  if (typeof c !== 'string' || !/^(\d{8}|\d{12,14})$/.test(c)) return false;
  const d = [...c].map(Number);
  const control = d.pop();
  const suma = d.reverse().reduce((s, n, i) => s + n * (i % 2 ? 1 : 3), 0);
  return (10 - (suma % 10)) % 10 === control;
}

/* "6X33.5", "20 x 21g": unidades × contenido · "x6", "X 40": solo unidades (no "x 90 g") */
const POR = /(?<![\d.,])(\d{1,3})(\s*[xX×]\s*\d)/;
const X_N = /((?:^|\s)[xX×]\s?)(\d{1,3})(?![\d.,]|\s*(?:g|gr|grs|kg|ml|l|lt|cc|cm|m|oz)(?![a-z]))/i;
const enRango = n => n >= 2 && n <= 200;

/** Unidades que trae cada paquete según un texto ("CHOCM 6X33.5" → 6). 0 si no lo dice. */
export function porPaquete(texto) {
  const t = String(texto || '');
  const a = t.match(POR);
  if (a && enRango(Number(a[1]))) return Number(a[1]);
  const b = t.match(X_N);
  return b && enRango(Number(b[2])) ? Number(b[2]) : 0;
}

/** Cambia las unidades por paquete dentro de un texto: ("CHOCM 5X33.5", 6) → "CHOCM 6X33.5" */
export function conPorPaquete(texto, n) {
  const t = String(texto || '');
  const a = t.match(POR);
  if (a && enRango(Number(a[1]))) return t.replace(POR, (_, __, resto) => n + resto);
  return t.replace(X_N, (_, antes) => antes + n);
}

/** Si la letra pequeña y el nombre dicen distinto: { texto: 5, nombre: 6 }. Si no, null. */
export function noCuadra(it) {
  const texto = porPaquete(it.texto), nombre = porPaquete(it.nombre);
  return texto && nombre && texto !== nombre ? { texto, nombre } : null;
}

/** "Nik Wafer fresa 6x27gr" → "Nik Wafer fresa" (nombre para vender por unidad) */
export function sinPresentacion(nombre) {
  const n = String(nombre || '')
    .replace(/(?<![\d.,])\d{1,3}\s*[xX×]\s*\d+([.,]\d+)?\s*(grs?|g|kg|ml|lt?|cc|oz)?\b/gi, ' ')
    .replace(/(^|\s)[xX×]\s?\d{1,3}(?![\d.,])\s*(unid(ades)?|und?|u)?\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  return (n || String(nombre || '').trim()).slice(0, 60).trim();
}

const VACIAS = new Set(['de', 'del', 'con', 'la', 'el', 'los', 'las', 'sabor', 'galleta', 'galletas']);
const palabras = nombre => new Set(sinPresentacion(nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter(p => p && !VACIAS.has(p)));
const comunes = (a, b) => { let n = 0; for (const p of a) if (b.has(p)) n++; return n; };

/** ¿Se llaman igual sin contar presentación ni palabras comunes? */
export function mismoNombre(a, b) {
  const x = palabras(a), y = palabras(b);
  return x.size > 0 && x.size === y.size && comunes(x, y) === x.size;
}

/** Productos de la boleta que pagó este gasto (los de su categoría, o todos si fue el único). */
export function itemsDeGasto(gasto, boletas, transacciones) {
  const b = gasto?.boleta_id && boletas.find(x => x.id === gasto.boleta_id);
  if (!b) return [];
  const hermanos = transacciones.filter(t => t.boleta_id === b.id);
  if (hermanos.length <= 1) return b.items;
  return b.items.filter(it => it.categoria === gasto.categoria);
}

/**
 * Qué compra corresponde a cada producto de la boleta: Map(índice → compra).
 * Las compras nuevas guardan su origen; las anotadas a mano se reconocen por
 * el costo y el nombre.
 * nombreDe: id del producto del negocio → su nombre.
 */
export function emparejar(items, compras, nombreDe) {
  const m = new Map();
  const libres = new Set(compras);
  const unir = (i, c) => { m.set(i, c); libres.delete(c); };
  items.forEach((it, i) => {
    const c = it.producto_id && [...libres].find(x => x.origen_id === it.producto_id);
    if (c) unir(i, c);
  });
  const pares = [];
  items.forEach((it, i) => {
    if (m.has(i)) return;
    for (const c of libres) {
      if (c.origen_id) continue;
      const iguales = comunes(palabras(it.nombre), palabras(nombreDe(c.producto_id)));
      const costo = c.costo_cent === it.total_cent;
      if (costo || iguales) pares.push({ i, c, peso: (costo ? 10 : 0) + (iguales ? 12 + iguales : 0) });
    }
  });
  pares.sort((a, b) => b.peso - a.peso);
  for (const { i, c } of pares) if (!m.has(i) && libres.has(c)) unir(i, c);
  return m;
}

/**
 * Reparte lo que de verdad se pagó entre las categorías de la boleta, en proporción
 * (un descuento que la boleta no trae). reparto: [[categoria, cent]] → igual, sumando `pagado`.
 */
export function repartirPago(reparto, pagado) {
  const suma = reparto.reduce((s, [, c]) => s + c, 0);
  if (!pagado || !suma || suma === pagado) return reparto;
  const r = reparto.map(([cat, c]) => [cat, Math.floor(c * pagado / suma)]);
  const mayor = r.reduce((m, x) => x[1] > m[1] ? x : m, r[0]);
  mayor[1] += pagado - r.reduce((s, [, c]) => s + c, 0);
  return r.filter(([, c]) => c > 0);
}

/** Precio de venta sugerido: costo por unidad + 70 %, redondeado a 10 céntimos. */
export const precioSugerido = costoUnidad => costoUnidad > 0 ? Math.max(10, Math.ceil(costoUnidad * 1.7 / 10) * 10) : 0;

/**
 * Los productos de un gasto con boleta que aún no son compra del negocio, ya
 * llenos: { item, marcado, neg_id, nombre, cant, porPaq, costo, precio, sugerido }.
 * porPaq = 0 cuando no se sabe (hay que preguntarlo).
 */
export function filasParaNegocio(gasto, { boletas, transacciones, compras, productos }) {
  const nombreDe = id => productos.find(p => p.id === id)?.nombre || '';
  const deGasto = t => compras.filter(c => c.transaccion_id === t.id);
  const items = itemsDeGasto(gasto, boletas, transacciones);
  const hechas = emparejar(items, deGasto(gasto), nombreDe);

  /** La última vez que se compró este producto: qué es en el negocio y cuántas traía */
  const historial = id => {
    const fechas = transacciones.filter(t => t.boleta_id && t.id !== gasto.id && deGasto(t).length)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    for (const t of fechas) {
      const its = itemsDeGasto(t, boletas, transacciones);
      for (const [i, c] of emparejar(its, deGasto(t), nombreDe)) {
        if (its[i].producto_id !== id || !nombreDe(c.producto_id)) continue;
        const n = c.unidades / its[i].cantidad;
        return { neg_id: c.producto_id, porPaq: Number.isInteger(n) ? n : 0 };
      }
    }
    return null;
  };

  return items.map((item, i) => ({ item, i })).filter(({ i }) => !hechas.has(i)).map(({ item }) => {
    const antes = item.producto_id ? historial(item.producto_id) : null;
    const prod = productos.find(p => p.id === antes?.neg_id)
      || productos.find(p => !p.archivado && mismoNombre(p.nombre, item.nombre));
    const cant = item.unidad === 'u' && Number.isInteger(item.cantidad) ? item.cantidad : 1;
    // Seis o más iguales sin decir "6x…" suelen ser unidades sueltas (una docena de chifles)
    const porPaq = antes?.porPaq || porPaquete(item.nombre) || porPaquete(item.texto) || (cant >= 6 ? 1 : 0);
    const precio = prod ? prod.precio_cent : porPaq ? precioSugerido(item.total_cent / (cant * porPaq)) : 0;
    return { item, marcado: true, neg_id: prod?.id || '', nombre: prod?.nombre || sinPresentacion(item.nombre),
      cant, porPaq, costo: item.total_cent, precio, sugerido: !prod };
  });
}
