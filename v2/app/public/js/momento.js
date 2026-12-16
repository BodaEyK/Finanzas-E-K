/* ============================================================
   La hora de cada movimiento (sin pantalla)

   1. La que se puso o trajo el aviso o la constancia (fila.hora).
   2. Si se anotó el mismo día, la hora en que se anotó.
   3. Si se anotó otro día: "anotado 9:10 p. m.".
   Lo cargado de las hojas antiguas no guardó la hora: sale sin ella.
   ============================================================ */

const dos = n => String(n).padStart(2, '0');

/** '18:21' → '6:21 p. m.' */
export function hora12(hm) {
  const [h, m] = hm.split(':').map(Number);
  return `${h % 12 || 12}:${dos(m)} ${h < 12 ? 'a. m.' : 'p. m.'}`.replaceAll(' ', '\u00a0');   // no se parte en dos líneas
}
/** Instante → { dia: 'AAAA-MM-DD', hm: 'HH:MM' } en la hora del teléfono. */
export function enLocal(iso) {
  const d = new Date(iso);
  return { dia: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`, hm: `${dos(d.getHours())}:${dos(d.getMinutes())}` };
}
export const horaDeIso = iso => hora12(enLocal(iso).hm);

/* Los ids de la app son 32 hexadecimales; los de la primera versión, "tx_…".
   Otro id es de una carga desde hojas: su creado_en es el de la carga. */
const CON_HORA = /^([0-9a-f]{32}|tx_)/;
/** Cuándo se anotó: { dia, hm }, o null si no se sabe. */
export const anotadoEn = fila => fila.creado_en && CON_HORA.test(fila.id) ? enLocal(fila.creado_en) : null;

/** La hora en que pasó ('HH:MM'), o '' si no se sabe. */
export function horaDe(fila) {
  if (fila.hora) return fila.hora;
  const a = anotadoEn(fila);
  return a && a.dia === fila.fecha ? a.hm : '';
}
/** '6:21 p. m.', 'anotado 9:10 p. m.' o ''. */
export function textoHora(fila) {
  const hm = horaDe(fila);
  if (hm) return hora12(hm);
  const a = anotadoEn(fila);
  return a ? `anotado ${hora12(a.hm)}` : '';
}
/** Para sumar al final de una línea: ' · 6:21 p. m.' o ''. */
export const conHora = fila => { const t = textoHora(fila); return t ? ` · ${t}` : ''; };

/** Lo más nuevo primero; en el mismo día, por su hora. Lo que no la tiene, al final del día. */
export const masNuevo = (a, b) => b.fecha.localeCompare(a.fecha) || horaDe(b).localeCompare(horaDe(a))
  || (b.actualizado_en || '').localeCompare(a.actualizado_en || '');
