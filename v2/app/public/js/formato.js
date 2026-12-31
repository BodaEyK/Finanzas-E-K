/* Formato de montos y fechas (Perú, soles) */

const moneda = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', minimumFractionDigits: 2 });
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 125050 → "S/ 1,250.50" */
export function soles(cent) {
  return moneda.format((cent || 0) / 100).replace(/ /g, ' ');
}

/** 2360 → "$23.60" */
export const dolares = cent => '$' + ((cent || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Con signo para movimientos: "+ S/ 10.00" / "− S/ 10.00" */
export function solesConSigno(cent, tipo) {
  return (tipo === 'Ingreso' ? '+ ' : '− ') + soles(Math.abs(cent));
}

/** "12,50" / "12.50" / "1,250.5" → 1250 céntimos. null si no es válido. */
export function aCentimos(texto) {
  if (typeof texto !== 'string') return null;
  let t = texto.trim().replace(/\s|S\/\.?/gi, '');
  if (!t) return null;
  // Si tiene coma y punto, el último es el decimal; si solo coma, es decimal.
  const ultComa = t.lastIndexOf(','), ultPunto = t.lastIndexOf('.');
  if (ultComa > -1 && ultPunto > -1) {
    const dec = ultComa > ultPunto ? ',' : '.';
    t = t.replace(dec === ',' ? /\./g : /,/g, '').replace(',', '.');
  } else if (ultComa > -1) {
    t = t.replace(',', '.');
  }
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const cent = Math.round(Number(t) * 100);
  return Number.isSafeInteger(cent) ? cent : null;
}

/** 1250 → "12.50" para poner en un campo */
export function centimosATexto(cent) {
  return ((cent || 0) / 100).toFixed(2);
}

/* ---------- Fechas (siempre en la hora del teléfono) ---------- */
const dos = n => String(n).padStart(2, '0');

export function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

export function mesActual() {
  const d = new Date();
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}

/** '2026-12' → 'diciembre 2026' */
export function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
}

/** '2027-02' → 'febrero' */
export const mesSolo = mes => nombreMes(mes).split(' ')[0];

/** '2026-12' ± n meses */
export function sumarMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}

/** '2026-12-05' → 'Hoy' / 'Ayer' / '5 dic' / '5 dic 2025' */
export function fechaCorta(iso) {
  const hoy = hoyISO();
  if (iso === hoy) return 'Hoy';
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  if (iso === `${ayer.getFullYear()}-${dos(ayer.getMonth() + 1)}-${dos(ayer.getDate())}`) return 'Ayer';
  const [a, m, d] = iso.split('-').map(Number);
  const base = `${d} ${MESES_CORTOS[m - 1]}`;
  return a === new Date().getFullYear() ? base : `${base} ${a}`;
}

/** '2026-12-05' → 'Hoy, 5 dic' (para el botón de fecha) */
export function fechaBoton(iso) {
  const corta = fechaCorta(iso);
  const [, m, d] = iso.split('-').map(Number);
  return corta === 'Hoy' || corta === 'Ayer' ? `${corta}, ${d} ${MESES_CORTOS[m - 1]}` : corta;
}

export function rangoFechas(desde, hasta) {
  return desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`;
}

/** Escapa texto para meterlo en HTML */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Para buscar sin importar tildes ni mayúsculas */
export function normalizar(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** "ene", "feb"… para ejes de gráficos */
export function mesCorto(mes) {
  const m = Number(mes.split('-')[1]);
  return MESES_CORTOS[m - 1];
}

/** Cantidad legible: 3 → "3", 1.2 kg → "1.2 kg" */
export function cantidadTexto(cantidad, unidad) {
  const n = Number.isInteger(cantidad) ? String(cantidad) : cantidad.toLocaleString('es-PE', { maximumFractionDigits: 3 });
  return unidad === 'u' ? n : `${n} ${unidad}`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** '2026-12-12' → 'Hoy · sábado 12' / 'Ayer · viernes 11' / 'Lunes 8' (para agrupar por día) */
export function tituloDia(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const dia = `${DIAS[new Date(a, m - 1, d).getDay()]} ${d}`;
  const corta = fechaCorta(iso);
  return corta === 'Hoy' || corta === 'Ayer' ? `${corta} · ${dia}` : dia.replace(/^./, c => c.toUpperCase());
}
