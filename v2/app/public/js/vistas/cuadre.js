/* ============================================================
   El saldo de Inicio: la plata de las cuentas, si cuadra con lo anotado
   y, si no, dónde buscar.
   ============================================================ */

import { estado, guardarJuntos } from '../estado.js';
import { cuadrar } from '../cuadre.js';
import { soles, fechaCorta, esc, mesActual, mesSolo } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { esMio, dueno } from '../personas.js';
import { nombreCortoNegocio } from '../negocio.js';
import { nombreDeCuenta } from './cuentas.js';
import { abrirRegistro } from './registro.js';

const conSigno = cent => `${cent < 0 ? '− ' : ''}${soles(Math.abs(cent))}`;
const mia = c => c.creado_por === estado.usuario?.email;
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
/** "16 dic" sin "Hoy" ni "Ayer" en medio de una frase. */
const dia = iso => fechaCorta(iso).replace(/^(Hoy|Ayer)$/, x => x.toLowerCase());

/** El saldo grande. r: resumen del mes que se mira. */
export function htmlSaldo(r) {
  const q = cuadrar(estado), hoy = estado.mes === mesActual();
  if (!q) return hero('Saldo acumulado', r.saldo, `<div class="nota">${r.saldoAnterior !== 0 ? `Viene ${soles(r.saldoAnterior)} de meses anteriores` : 'Sin arrastre de meses anteriores'}</div>`) + cajas(r);
  // Las cuentas dicen lo de hoy: otro mes sale de lo anotado, con el mismo ajuste
  if (!hoy) return hero(`Saldo al cierre de ${mesSolo(estado.mes)}`, r.saldo + (q.hecho ? q.inicial : 0), '<div class="nota">Según lo anotado</div>') + cajas(r);
  const ajenas = estado.cuentas.some(c => !c.archivado && !esMio(c));
  return hero(ajenas ? 'Tienen en sus cuentas' : 'Tienes en tus cuentas', q.enCuentas, `
    <button type="button" class="cuadre-linea" data-cuadre>${q.falta
      ? `${icono.alerta(15)}<span>Hay ${soles(Math.abs(q.falta))} sin explicar · <u>Ver por qué</u></span>`
      : `${icono.check(15)}<span>Cuadra con lo anotado</span>`}</button>`) + cajas(r);
}
const hero = (etiqueta, cent, nota) => `
    <section class="card hero saldo" aria-label="${esc(etiqueta)}">
      <div>
        <div class="etiqueta">${esc(etiqueta)}</div>
        <div class="cifra${cent < 0 ? ' neg' : ''}">${conSigno(cent)}</div>
        ${nota}
      </div>
    </section>`;
const cajas = r => `
    <div class="kpis">
      <section class="kpi"><div class="etiqueta">Ingresos de ${mesSolo(estado.mes)}</div><div class="cifra c-ingreso">${soles(r.ingresos)}</div></section>
      <section class="kpi"><div class="etiqueta">Gastos de ${mesSolo(estado.mes)}</div><div class="cifra c-gasto">${soles(r.gastos)}</div></section>
    </div>`;

/** Lo comprado con tarjeta que todavía no sale de la cuenta (va debajo de las cuentas). */
export function htmlPorPagar() {
  const q = estado.mes === mesActual() && cuadrar(estado);
  return q && q.tarjeta ? `
    <div><div class="cuenta-bloque"><div><span>Compras con tarjeta por pagar</span><strong class="c-ahorro">${conSigno(q.tarjeta)}</strong></div></div>
      <p class="ayuda" style="text-align:left;margin:8px 4px 0">Ya cuentan como gasto, pero salen de tu cuenta recién cuando pagas la tarjeta. La app lo tiene en cuenta al comparar.</p></div>` : '';
}

export const conectarSaldo = cont => cont.querySelector('[data-cuadre]')?.addEventListener('click', abrirCuadre);

/* ---------- Ver por qué ---------- */
function filaPendiente(p, i) {
  const f = p.fila, monto = soles(Math.abs(p.cent));
  const [ico, titulo, meta, boton] = {
    tx: () => [icono.billetera(19), `Un ${f.tipo.toLowerCase()} sin cuenta`, `${f.descripcion} · ${dia(f.fecha)}. Dice cuánto, pero no ${f.tipo === 'Gasto' ? 'de dónde salió' : 'a dónde entró'}`, f.tipo === 'Gasto' ? 'Decir de dónde salió' : 'Decir a dónde entró'],
    pago: () => [icono.tarjeta(19), 'Un pago de la tarjeta sin cuenta', `${dia(f.fecha)} · no dice de qué cuenta salió`, 'Ver la tarjeta'],
    saldo: () => { const c = estado.cuentas.find(x => x.id === f.a_id); return [icono.cambio(19), `Corregiste el saldo${c ? ` de ${nombreDeCuenta(c)}` : ''}`, `${dia(f.fecha)} · ${p.cent < 0 ? 'había menos de lo anotado' : 'había más de lo anotado'}`, mia(f) ? 'Aceptar la diferencia' : '']; },
    nueva: () => [icono.billetera(19), `Cuenta nueva: ${nombreDeCuenta(f)}`, `Se abrió con esa plata el ${dia(f.desde)}`, mia(f) ? 'Aceptar como saldo inicial' : ''],
    cerrada: () => [icono.billetera(19), `Ya no usas ${nombreDeCuenta(f)}`, `La cuenta quedó con ${conSigno(-p.cent)}`, mia(f) ? 'Aceptar la diferencia' : ''],
  }[p.clase]();
  return `
    <div class="cuadre-item">
      <div class="lista"><div class="mov">${`<span class="logo-l arena" aria-hidden="true">${ico}</span>`}
        <span class="izq"><span class="desc" style="display:block;white-space:normal">${esc(titulo)}</span><span class="meta completa" style="display:block">${esc(meta)}</span></span>
        <span class="der"><span class="monto">${monto}</span></span></div></div>
      ${boton ? `<button type="button" class="btn btn-primario btn-bloque" data-resolver="${i}">${boton}</button>` : `<p class="ayuda" style="text-align:left">Lo corrige ${esc(dueno(f))} desde su celular.</p>`}
    </div>`;
}

const RESOLVER = {
  tx: f => luego(() => abrirRegistro(f)),
  pago: () => luego(() => { location.hash = '#/tarjeta'; }),
  cerrada: f => marcar(inicialOk([f], 0), inicialOk([f], 1), 'Diferencia aceptada'),
  saldo: f => marcar([{ tabla: 'cuenta_movs', datos: { id: f.id, notas: 'Diferencia aceptada' } }], [{ tabla: 'cuenta_movs', datos: { id: f.id, notas: '' } }], 'Diferencia aceptada'),
  nueva: f => marcar(inicialOk([f], 1), inicialOk([f], 0), 'Saldo inicial aceptado'),
};
const inicialOk = (cuentas, v) => cuentas.map(c => ({ tabla: 'cuentas', datos: { id: c.id, inicial_ok: v } }));
async function marcar(cambios, volver, texto) {
  await guardarJuntos(cambios);
  cerrarHojaYVolver();
  aviso(texto, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarJuntos(volver) });
}

export function abrirCuadre() {
  const q = cuadrar(estado);
  if (!q) return;
  const mias = estado.cuentas.filter(c => !c.archivado && mia(c));
  if (!q.hecho && q.inicial && mias.length) { abrirAjuste(q, mias); return; }
  const fila = (t, cent, clase = '') => cent ? `<div class="${clase}"><span>${t}</span><span>${conSigno(cent)}</span></div>` : '';
  const suma = q.pendientes.reduce((s, p) => s + p.cent, 0);
  const cuantos = q.pendientes.length;
  abrirHoja({
    titulo: q.falta ? 'Por qué no cuadra' : 'Cuadra con lo anotado',
    cuerpo: `
      ${cuantos ? q.pendientes.map(filaPendiente).join('') : ''}
      <span class="etiqueta">La cuenta completa</span>
      <div class="cuenta-bloque">
        <div><span>Lo anotado: ingresos menos gastos</span><span>${conSigno(q.anotado)}</span></div>
        ${q.hecho ? fila('Ajuste de saldo inicial', q.inicial) : ''}
        ${fila('Compras con tarjeta por pagar', q.tarjeta)}
        ${fila(`Plata de ${esc(estado.negocios.length === 1 ? nombreCortoNegocio(estado.negocios[0]) : 'tus negocios')} en tus cuentas`, q.negocio)}
        ${fila('Sin explicar', suma + (q.hecho ? 0 : q.inicial), 'c-ahorro')}
        <div class="fin"><span>En las cuentas</span><span>${conSigno(q.enCuentas)}</span></div>
      </div>
      ${q.hecho && mias.some(c => c.inicial_ok) ? '<button type="button" class="btn-texto" id="qQuitar">Quitar el ajuste inicial</button>' : ''}`,
    alMontar: hoja => {
      hoja.querySelectorAll('[data-resolver]').forEach(b => b.addEventListener('click', () => {
        b.disabled = true;
        const p = q.pendientes[Number(b.dataset.resolver)];
        RESOLVER[p.clase](p.fila);
      }));
      hoja.querySelector('#qQuitar')?.addEventListener('click', () => {
        const con = mias.filter(c => c.inicial_ok);
        marcar(inicialOk(con, 0), inicialOk(con, 1), 'Ajuste quitado');
      });
    },
  });
}

/* ---------- El ajuste, una sola vez ---------- */
function abrirAjuste(q, mias) {
  abrirHoja({
    titulo: 'Ajuste de saldo inicial',
    cuerpo: `
      <div class="cuenta-bloque">
        <div><span>Lo anotado hasta el ${esc(dia(q.desde))}</span><span>${conSigno(q.saldoInicial - q.inicial)}</span></div>
        <div><span>Lo que tenías en tus cuentas</span><span>${conSigno(q.saldoInicial)}</span></div>
        <div class="fin c-ahorro"><span>Ajuste</span><span>${conSigno(q.inicial)}</span></div>
      </div>
      <div class="aviso bien"><strong>No es un gasto.</strong> No cambia tus gastos, tu presupuesto ni tus reportes. Solo corrige el saldo.</div>`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="qHacer">Hacer el ajuste</button>
      <button type="button" class="btn btn-secundario btn-bloque" id="qNo">Ahora no</button>`,
    alMontar: hoja => {
      hoja.querySelector('#qNo').addEventListener('click', () => cerrarHojaYVolver());
      hoja.querySelector('#qHacer').addEventListener('click', e => {
        e.currentTarget.disabled = true;
        marcar(inicialOk(mias, 1), inicialOk(mias, 0), 'Listo: el saldo ya cuadra con tus cuentas');
      });
    },
  });
}
