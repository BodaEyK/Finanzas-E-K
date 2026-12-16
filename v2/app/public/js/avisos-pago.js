/* ============================================================
   Lee el aviso de una app de pago (sin pantalla; también lo usa el servidor)

   Formatos comprobados con pagos reales:
     Sip        "Has enviado el monto de S/ 1.62"            (no dice a quién)
     Sip        "<nombre> te pagó S/1.62"
     Interbank  "TRAN S/ 1.62 A: <nombre> (15/12/2026 …)"    (Plin)
     Interbank  "<nombre> te plineó S/1.62"                  (al recibir)
     Yape       "<nombre> te envió un pago por S/ 1.62."     (solo al recibir)
   El resto (compras con tarjeta, BCP…) se reconoce por sus verbos, hasta
   ver cómo los escribe cada banco.
   ============================================================ */

export const APPS = {
  'com.bcp.innovacxion.yapeapp': 'yape',
  'pe.solera.tarjetaoh': 'sip',
  'pe.com.interbank.mobilebanking': 'interbank',
  'com.bcp.bank.bcp': 'bcp',
};

const MONTO = String.raw`(S\/\.?|US\$|USD|\$)\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;
const RE_MONTO = new RegExp(MONTO, 'i');
const centimos = t => Math.round(Number(t.replace(/,/g, '')) * 100);
const limpioNombre = t => String(t || '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

const PUBLICIDAD = /\bT\s*y\s*C\b|\bTyC\b|T&C|sorteo|participa|inscr[ií]bete|promoci[oó]n|descuento|oferta|cr[eé]dito en minutos|solic[ií]talo|aprovecha|g[aá]nate|regalo|abre tu cuenta|evaluaci[oó]n crediticia/i;

/** Quita los códigos que no hace falta guardar ("El cód. de seguridad es: 123"). */
export const sinCodigos = t => String(t || '')
  .replace(/\s*(?:el\s+)?c[oó]d(?:igo|\.)?\s+de\s+(?:seguridad|verificaci[oó]n|aprobaci[oó]n)[^\d]{0,12}\d{3,8}\.?/gi, '').trim();

/** Claves de un solo uso: no son un pago y no se guardan. */
const ES_CLAVE = /\b(clave|token|otp)\b[^.]{0,40}\b\d{4,8}\b/i;

/**
 * { sentido: 'salio' | 'entro', cent, usd, quien, canal, credito } o null si no es un pago.
 * usd: el monto está en dólares. credito: el aviso habla de una tarjeta de crédito.
 */
export function leerAviso({ titulo = '', texto = '' }) {
  const todo = `${titulo}\n${texto}`.replace(/\r/g, '');
  const m = RE_MONTO.exec(texto) || RE_MONTO.exec(titulo);
  if (!m) return null;
  const base = { cent: centimos(m[2]), usd: !/^S/i.test(m[1]), quien: '', canal: '', credito: /cr[eé]dito/i.test(todo) };
  if (!(base.cent > 0)) return null;

  let r = /^\s*(.+?)\s+te\s+(?:pag[oó]|yape[oó]|pline[oó]|sipe[oó]|envi[oó]|transfiri[oó]|deposit[oó])(?=\s|$)/im.exec(texto);
  if (r) return { ...base, sentido: 'entro', quien: limpioNombre(r[1]) };
  r = /\bTRAN\b[^\n]*(?:\n\s*)?\bA:\s*([^\n(]+)/i.exec(texto);
  if (r) return { ...base, sentido: 'salio', quien: limpioNombre(r[1]), canal: 'Plin' };
  if (/has enviado|pago ha sido enviado/i.test(todo)) return { ...base, sentido: 'salio' };

  // Desde aquí son formatos todavía no vistos: la publicidad también nombra montos
  if (PUBLICIDAD.test(todo)) return null;
  if (/\b(recibiste|te abonaron|abono|dep[oó]sito recibido|devoluci[oó]n)\b/i.test(todo)) return { ...base, sentido: 'entro' };
  if (/\b(compra|consumo|pagaste|retiro|retiraste|transferiste|yapeaste|plineaste|enviaste|pago realizado|cargo)\b/i.test(todo)) {
    r = /\ben\s+([A-Z0-9][^\n.,(]{2,50}?)(?=\s+(?:por|con|el|de)\b|[.,(\n]|$)/.exec(texto);
    return { ...base, sentido: 'salio', quien: limpioNombre(r?.[1]) };
  }
  return null;
}

/** ¿Vale la pena guardarlo? La publicidad y las claves se descartan. */
export const avisoUtil = a => !ES_CLAVE.test(`${a.titulo} ${a.texto}`) && (!!leerAviso(a) || !PUBLICIDAD.test(`${a.titulo} ${a.texto}`));

/** Mismo nombre aunque venga en otro orden ("Ana Ruiz Paz" = "Ruiz Paz Ana"). */
export function mismoNombre(a, b) {
  const p = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');
  return !!p(a) && p(a) === p(b);
}

const MIN_PAREJA = 15;   // minutos entre los dos avisos de un mismo traspaso
/**
 * Junta los dos avisos de pasar plata entre cuentas propias.
 * lista: [{ aviso, pago, cuenta }] con cuenta = la cuenta propia que movió.
 * Devuelve [{ tipo: 'pago', ...x } | { tipo: 'traspaso', de, a }] del más nuevo al más viejo.
 */
export function emparejar(lista) {
  const orden = [...lista].sort((x, y) => x.aviso.recibido_en.localeCompare(y.aviso.recibido_en));
  const usados = new Set(), salida = [];
  for (const x of orden) {
    if (usados.has(x) || x.pago.sentido !== 'salio' || !x.cuenta) continue;
    const t = Date.parse(x.aviso.recibido_en);
    const y = orden.filter(z => !usados.has(z) && z.pago.sentido === 'entro' && z.cuenta && z.cuenta.id !== x.cuenta.id
      && z.pago.cent === x.pago.cent && z.pago.usd === x.pago.usd
      && Math.abs(Date.parse(z.aviso.recibido_en) - t) <= MIN_PAREJA * 60_000)
      .sort((p, q) => Math.abs(Date.parse(p.aviso.recibido_en) - t) - Math.abs(Date.parse(q.aviso.recibido_en) - t))[0];
    if (!y) continue;
    usados.add(x); usados.add(y);
    salida.push({ tipo: 'traspaso', de: x, a: y, nombre: mismoNombre(x.pago.quien, y.pago.quien) });
  }
  for (const x of orden) if (!usados.has(x)) salida.push({ tipo: 'pago', ...x });
  const cuando = s => (s.tipo === 'traspaso' ? s.de : s).aviso.recibido_en;
  return salida.sort((x, y) => cuando(y).localeCompare(cuando(x)));
}
