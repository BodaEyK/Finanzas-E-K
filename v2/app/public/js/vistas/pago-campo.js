/* "¿Con qué pagaste?": efectivo, una de tus cuentas o la tarjeta de crédito
   (y quién la usó). En un ingreso: "¿A dónde entró?".
   Lo usan el registro y la revisión de una boleta.
   Sin cuentas ni tarjetas guardadas, no aparece nada. */

import { estado } from '../estado.js';
import { cicloDe, limitePago } from '../tarjeta.js';
import { saldoCuenta, nombreCorto } from '../cuentas.js';
import { esc, fechaCorta, mesSolo, soles } from '../formato.js';

export const tarjetasActivas = () => estado.tarjetas.filter(t => !t.archivado);
export const nombrePila = m => String(m?.nombre || '').trim().split(/\s+/)[0];

/* En las listas el efectivo va al final; al elegir con qué se pagó, primero */
const ORDEN = { banco: 1, billetera: 2, efectivo: 3 };
export const ordenarCuentas = lista => [...lista].sort((a, b) => ORDEN[a.clase] - ORDEN[b.clase] || (a.creado_en || a.actualizado_en || '').localeCompare(b.creado_en || b.actualizado_en || ''));

/* La última forma de pago usada en este teléfono */
const clave = tipo => tipo === 'Ingreso' ? 'cuenta-ingreso' : 'cuenta-gasto';
const ultima = tipo => { try { return localStorage.getItem(clave(tipo)) || ''; } catch { return ''; } };
/** La cuenta propia con que se pagó el último gasto en este teléfono ('' si fue otra cosa). */
export const ultimaCuenta = () => estado.cuentas.some(c => c.id === ultima('Gasto') && !c.archivado && c.creado_por === estado.usuario?.email) ? ultima('Gasto') : '';

/**
 * inicial: { id, tarjeta_id, usado_por, cuenta_id } · nuevo: propone la última usada
 * fecha, tipo, monto(): los del movimiento · alCambiar(tarjeta|null)
 * alDolares: si viene, ofrece "¿Fue en dólares?"
 * Devuelve { hay, tarjeta(), valor(), error(), ponerFecha(f), ponerTipo(t), refrescar(), recordar() }
 */
export function montarCampoPago(caja, { inicial = {}, nuevo = false, fecha, tipo = 'Gasto', monto = () => 0, alCambiar = () => {}, alDolares = null }) {
  // Lo que ya no se usa (o es de la otra persona) solo aparece si este movimiento lo tenía
  const tarjetas = estado.tarjetas.filter(t => !t.archivado || t.id === inicial.tarjeta_id);
  const cuentas = ordenarCuentas(estado.cuentas.filter(c => (!c.archivado && c.creado_por === estado.usuario?.email) || c.id === inicial.cuenta_id))
    .sort((a, b) => (b.clase === 'efectivo') - (a.clase === 'efectivo'));
  const proponer = nuevo && !inicial.tarjeta_id && !inicial.cuenta_id && cuentas.length > 0;
  let dia = fecha, quien = inicial.usado_por || estado.usuario?.email || '';

  const tarjetaDe = id => tarjetas.find(t => t.id === id) || null;
  const cuentaDe = id => cuentas.find(c => c.id === id) || null;
  const propuesta = t => {
    const id = ultima(t);
    const tj = t === 'Gasto' && tarjetaDe(id);
    return cuentaDe(id) || (tj && dia >= tj.desde) ? id : null;   // null = todavía no se eligió
  };
  // Una elección por tipo: cambiar a Ingreso y volver no la pierde. '' = "Efectivo o cuenta"
  const elegidas = {
    Gasto: proponer ? propuesta('Gasto') : inicial.tarjeta_id || inicial.cuenta_id || '',
    Ingreso: proponer ? propuesta('Ingreso') || '' : inicial.cuenta_id || '',
  };
  const tarjeta = () => tipo === 'Gasto' ? tarjetaDe(elegidas.Gasto) : null;
  const cuenta = () => cuentaDe(elegidas[tipo]);
  const antesDeTiempo = () => !!tarjeta() && dia < tarjeta().desde;

  const api = {
    hay: tarjetas.length > 0 || cuentas.length > 0,
    tarjeta,
    valor: () => tarjeta() ? { tarjeta_id: tarjeta().id, usado_por: quien, cuenta_id: '' }
      : { tarjeta_id: '', usado_por: '', cuenta_id: cuenta()?.id || '' },
    error: () => !api.hay ? '' : elegidas[tipo] === null ? 'Elige con qué pagaste.'
      : antesDeTiempo() ? `Con esta tarjeta empiezas el ${fechaCorta(tarjeta().desde)}: elige otra forma de pago o cambia la fecha.` : '',
    ponerFecha: f => { dia = f; pintar(); },
    ponerTipo: t => { if (t !== tipo) { tipo = t; pintar(); } },
    refrescar: () => { const n = caja.querySelector('[data-nota]'); if (n) n.innerHTML = nota(); },
    recordar: () => { try { if (elegidas[tipo]) localStorage.setItem(clave(tipo), elegidas[tipo]); } catch { /* sin almacenamiento */ } },
  };
  if (!api.hay) { caja.innerHTML = ''; return api; }

  const otros = { ...estado, transacciones: estado.transacciones.filter(t => t.id !== inicial.id) };   // sin contar el que se edita
  function nota() {
    const t = tarjeta(), c = cuenta();
    if (t) {
      if (antesDeTiempo()) return `<div class="aviso warn" role="status">Con esta tarjeta empiezas a anotar el ${esc(fechaCorta(t.desde))}. Lo comprado antes entra en el pago que anotas como siempre.</div>`;
      const ciclo = cicloDe(t, dia);
      return `<div class="aviso bien">Entra en el pago de <strong>${esc(mesSolo(ciclo))}</strong> (antes del ${Number(limitePago(t, ciclo).slice(8))}).</div>`;
    }
    if (!c) return '';
    const corto = esc(nombreCorto(c, cuentas, false));
    if (dia < c.desde) return `<div class="aviso info">Es de antes de agregar <strong>${corto}</strong>: no cambia su saldo.</div>`;
    const cent = monto() || 0;
    if (!cent) return '';
    const queda = saldoCuenta(c, otros) + (tipo === 'Gasto' ? -cent : cent);
    if (queda < 0) return `<div class="aviso warn">Según la app no alcanza en <strong>${corto}</strong>: quedaría − ${soles(-queda)}. Puedes guardar igual y comprobar su saldo después.</div>`;
    return `<div class="aviso bien">${tipo === 'Gasto' ? 'Baja de tu' : 'Entra a tu'} <strong>${corto}</strong>: quedarán ${soles(queda)}.</div>`;
  }

  function pintar() {
    const gasto = tipo === 'Gasto';
    if (!gasto && !cuentas.length) { caja.innerHTML = ''; return; }
    const chip = (attr, texto, si) => `<button type="button" class="chip" role="radio" ${attr} aria-checked="${si}">${esc(texto)}</button>`;
    const actual = elegidas[tipo], t = tarjeta();
    // Los movimientos anteriores siguen como estaban: "Efectivo o cuenta"
    const sinCuenta = gasto ? (!cuentas.length || (!nuevo && !inicial.cuenta_id && !inicial.tarjeta_id)) : true;
    caja.innerHTML = `
      <div class="campo"><span class="etiqueta" id="pgCon">${gasto ? '¿Con qué pagaste?' : '¿A dónde entró?'}</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgCon">
          ${gasto && sinCuenta ? chip('data-con=""', 'Efectivo o cuenta', actual === '') : ''}
          ${cuentas.map(c => chip(`data-con="${esc(c.id)}"`, nombreCorto(c, cuentas), c.id === actual)).join('')}
          ${gasto ? tarjetas.map(x => chip(`data-con="${esc(x.id)}"`, tarjetas.length > 1 ? x.nombre : 'Crédito', x.id === actual)).join('') : ''}
          ${gasto ? '' : chip('data-con=""', 'Sin indicar', actual === '')}
        </div></div>
      ${t && estado.miembros.length > 1 ? `
      <div class="campo"><span class="etiqueta" id="pgQuien">¿Quién la usó?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgQuien">
          ${estado.miembros.map(m => chip(`data-quien="${esc(m.email)}"`, nombrePila(m), m.email === quien)).join('')}
        </div></div>` : ''}
      <div data-nota>${nota()}</div>
      ${t && alDolares ? '<button type="button" class="btn-texto" data-dolares style="align-self:flex-start">¿Fue en dólares?</button>' : ''}`;
  }
  caja.classList.add('campo-pago');
  caja.addEventListener('click', e => {
    const con = e.target.closest('[data-con]'), q = e.target.closest('[data-quien]');
    if (e.target.closest('[data-dolares]')) { alDolares(); return; }
    if (con) {
      elegidas[tipo] = con.dataset.con;
      pintar();
      alCambiar(tarjeta());
      caja.querySelector(`[data-con="${con.dataset.con}"]`)?.focus({ preventScroll: true });
    } else if (q) {
      quien = q.dataset.quien;
      pintar();
      caja.querySelector(`[data-quien="${CSS.escape(quien)}"]`)?.focus({ preventScroll: true });
    }
  });
  pintar();
  return api;
}
