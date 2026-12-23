/* "¿Con qué pagaste?": efectivo, una de tus cuentas o la tarjeta de crédito
   (y quién la usó). En un ingreso: "¿A dónde entró?".
   Lo usan el registro y la revisión de una boleta.
   Sin cuentas ni tarjetas guardadas, no aparece nada. */

import { estado } from '../estado.js';
import { cicloDe, limitePago } from '../tarjeta.js';
import { saldoCuenta, conQue, canalDe, claveDe, leerClave, formasDePago, esForma, canalesDe, madreDe, nombreCorto, tarjetaDeCuenta } from '../cuentas.js';
import { esc, fechaCorta, mesSolo, soles } from '../formato.js';
import { logoCuenta } from './plastico.js';
import { esMio, nombrePila, nombreCuenta } from '../personas.js';
import { nombreCortoNegocio, yapeActual } from '../negocio.js';

export const tarjetasActivas = () => estado.tarjetas.filter(t => !t.archivado);
export { nombrePila };

/* En las listas el efectivo va al final; al elegir con qué se pagó, primero */
const ORDEN = { banco: 1, billetera: 2, efectivo: 3 };
export const ordenarCuentas = lista => [...lista].sort((a, b) => ORDEN[a.clase] - ORDEN[b.clase] || (a.creado_en || a.actualizado_en || '').localeCompare(b.creado_en || b.actualizado_en || ''));

/* La última forma de pago usada en este teléfono */
const clave = tipo => tipo === 'Ingreso' ? 'cuenta-ingreso' : 'cuenta-gasto';
const ultima = tipo => { try { return localStorage.getItem(clave(tipo)) || ''; } catch { return ''; } };
/** Con qué cuenta propia se pagó el último gasto en este teléfono: { cuenta_id, canal } ('' si fue otra cosa). */
export function ultimaCuenta() {
  const u = leerClave(ultima('Gasto')), c = estado.cuentas.find(x => x.id === u.cuenta_id && !x.archivado && esMio(x));
  if (!c) return { cuenta_id: '', canal: '' };
  const madre = madreDe(c, estado.cuentas);
  return madre ? { cuenta_id: madre.id, canal: u.canal } : u;   // la alcancía no paga directo
}
/* Cómo salió la plata la última vez: de la cuenta ('debito'…) y de la alcancía */
const canalUsado = clase => { try { return localStorage.getItem(`canal-${clase}`) || ''; } catch { return ''; } };

/**
 * inicial: { id, tarjeta_id, usado_por, cuenta_id, canal, notas, alcancia } · nuevo: propone la última usada
 * fecha, tipo, monto(): los del movimiento · alCambiar(tarjeta|null)
 * persona: id de por quién se anota ('' = yo). Entonces solo sus cuentas, y la plata de un negocio
 * alDolares: si viene, ofrece "¿Fue en dólares?"
 * Devuelve { hay, tarjeta(), valor(), error(), ponerFecha(f), ponerTipo(t), ponerPersona(id), refrescar(), recordar() }
 */
export function montarCampoPago(caja, { inicial = {}, nuevo = false, fecha, tipo = 'Gasto', monto = () => 0, alCambiar = () => {}, alDolares = null, persona = '' }) {
  // Lo que ya no se usa (o es de la otra persona) solo aparece si este movimiento lo tenía
  let tarjetas, cuentas, negocios;
  const cargar = () => {
    tarjetas = estado.tarjetas.filter(t => (!persona && !t.archivado) || t.id === inicial.tarjeta_id);
    cuentas = ordenarCuentas(estado.cuentas.filter(c => (!c.archivado && (persona ? c.persona_id === persona : esMio(c))) || c.id === inicial.cuenta_id || c.id === inicial.alcancia?.de_id))
      .sort((a, b) => (b.clase === 'efectivo') - (a.clase === 'efectivo'));
    negocios = persona || inicial.caja ? estado.negocios.filter(n => !n.archivado || n.id === inicial.caja?.negocio_id) : [];
  };
  cargar();
  const proponer = nuevo && !inicial.tarjeta_id && !inicial.cuenta_id && cuentas.length > 0;
  let medioCaja = inicial.caja?.medio || 'efectivo';   // cómo salió la plata del negocio
  let dia = fecha, quien = inicial.usado_por || estado.usuario?.email || '', verOtras = false;

  const tarjetaDe = id => tarjetas.find(t => t.id === id) || null;
  const cuentaDe = clave => cuentas.find(c => c.id === leerClave(clave).cuenta_id) || null;
  /** El canal elegido o, si esa cuenta no lo tiene, el de la última vez (o el primero). */
  const canalValido = (c, canal) => {
    const xs = canalesDe(c, cuentas).map(([k]) => k), alc = !!madreDe(c, cuentas), antes = canalUsado(alc ? 'alcancia' : 'cuenta');
    return xs.includes(canal) ? canal : xs.includes(antes) ? antes : alc ? 'transferencia' : xs[0] || '';
  };
  const propuesta = t => {
    const id = ultima(t);
    const tj = t === 'Gasto' && tarjetaDe(id);
    if (tj) return dia >= tj.desde ? id : null;   // null = todavía no se eligió
    const c = cuentaDe(id);
    if (!c) return null;
    const { fijas, otras } = formasDePago(cuentas), clave = claveDe(c.id, t === 'Gasto' && madreDe(c, cuentas) ? canalValido(c, leerClave(id).canal) : leerClave(id).canal);
    return otras.includes(c) || fijas.some(x => esForma(x, clave)) ? clave : null;
  };
  const deInicial = inicial.caja ? `caja:${inicial.caja.negocio_id}` : inicial.tarjeta_id
    || (inicial.alcancia && tipo === 'Gasto' ? claveDe(inicial.alcancia.de_id, canalDe(inicial)) : inicial.cuenta_id ? claveDe(inicial.cuenta_id, canalDe(inicial)) : '');
  // Una elección por tipo: cambiar a Ingreso y volver no la pierde. '' = "Efectivo o cuenta"
  const elegidas = {
    Gasto: proponer ? propuesta('Gasto') : deInicial,
    Ingreso: proponer ? propuesta('Ingreso') || '' : inicial.tarjeta_id ? '' : deInicial,
  };
  const tarjeta = () => tipo === 'Gasto' ? tarjetaDe(elegidas.Gasto) : null;
  const cuenta = () => elegidas[tipo] ? cuentaDe(elegidas[tipo]) : null;
  const negocio = () => tipo === 'Gasto' && String(elegidas.Gasto || '').startsWith('caja:') ? negocios.find(n => n.id === elegidas.Gasto.slice(5)) || null : null;
  /** La cuenta por donde paga la alcancía elegida (null si no se eligió una). */
  const madre = () => tipo === 'Gasto' && cuenta() ? madreDe(cuenta(), cuentas) : null;
  const antesDeTiempo = () => !!tarjeta() && dia < tarjeta().desde;

  const api = {
    get hay() { return tarjetas.length > 0 || cuentas.length > 0 || negocios.length > 0; },
    tarjeta,
    // caja: si se pagó con la plata de un negocio · alcancia: si salió de ahí (ver guardarTransaccion)
    valor: () => tarjeta() ? { tarjeta_id: tarjeta().id, usado_por: quien, cuenta_id: '', canal: '', caja: null, alcancia: null }
      : negocio() ? { tarjeta_id: '', usado_por: '', cuenta_id: '', canal: '', caja: { negocio_id: negocio().id, medio: medioCaja, nombre: nombreCortoNegocio(negocio()) }, alcancia: null }
      : madre() ? { tarjeta_id: '', usado_por: '', cuenta_id: madre().id, canal: leerClave(elegidas[tipo]).canal, caja: null, alcancia: { de_id: cuenta().id } }
      : { tarjeta_id: '', usado_por: '', cuenta_id: cuenta()?.id || '', canal: cuenta() ? leerClave(elegidas[tipo]).canal : '', caja: null, alcancia: null },
    error: () => !api.hay ? '' : elegidas[tipo] === null ? (persona ? 'Elige con qué pagó.' : 'Elige con qué pagaste.')
      : antesDeTiempo() ? `Con esta tarjeta empiezas el ${fechaCorta(tarjeta().desde)}: elige otra forma de pago o cambia la fecha.` : '',
    ponerFecha: f => { dia = f; pintar(); },
    ponerTipo: t => { if (t !== tipo) { tipo = t; verOtras = false; pintar(); } },
    ponerPersona: id => {
      if (id === persona) return;
      persona = id;
      verOtras = false;
      cargar();
      // Con qué pagó cada quien es distinto: se vuelve a elegir (o lo que tenía, si se está editando)
      const vuelve = !nuevo && id === (inicial.persona_id || '');
      elegidas.Gasto = vuelve ? deInicial : !persona && cuentas.length ? propuesta('Gasto') : cuentas.length + negocios.length ? null : '';
      elegidas.Ingreso = vuelve && !inicial.tarjeta_id ? deInicial : (!persona && propuesta('Ingreso')) || '';
      pintar();
    },
    refrescar: () => { const n = caja.querySelector('[data-nota]'); if (n) n.innerHTML = nota(); },
    recordar: () => {
      try {
        if (!elegidas[tipo] || persona) return;
        localStorage.setItem(clave(tipo), elegidas[tipo]);
        const { canal } = leerClave(elegidas[tipo]);
        if (cuenta() && canal && (madre() || canal !== 'plin')) localStorage.setItem(`canal-${madre() ? 'alcancia' : 'cuenta'}`, canal);
      } catch { /* sin almacenamiento */ }
    },
  };

  // Sin contar el que se edita ni su paso de la alcancía
  const otros = { ...estado, transacciones: estado.transacciones.filter(t => t.id !== inicial.id), cuenta_movs: estado.cuenta_movs.filter(m => m.id !== inicial.alcancia?.id) };
  function nota() {
    const t = tarjeta(), c = cuenta(), n = negocio();
    if (n) return `<div class="aviso bien">Sale de la <strong>caja de ${esc(nombreCortoNegocio(n))}</strong> y queda anotado como “A la casa”. También cuenta como gasto de la casa.</div>`;
    if (t) {
      if (antesDeTiempo()) return `<div class="aviso warn" role="status">Con esta tarjeta empiezas a anotar el ${esc(fechaCorta(t.desde))}. Lo comprado antes entra en el pago que anotas como siempre.</div>`;
      const ciclo = cicloDe(t, dia);
      return `<div class="aviso bien">Entra en el pago de <strong>${esc(mesSolo(ciclo))}</strong> (antes del ${Number(limitePago(t, ciclo).slice(8))}).</div>`;
    }
    if (!c) return '';
    const m = madre(), cual = x => esc(persona ? nombreCuenta(x) : nombreCorto(x, cuentas));
    if (m) {
      const cent = monto() || 0, si = cent ? `: ${soles(cent)}` : '', queda = saldoCuenta(c, otros) - cent;
      return `<div class="aviso bien"><strong>La alcancía no paga directo.</strong> Se anotan dos cosas:<br>1. ${cual(c)} » ${cual(m)}${si}<br>2. El pago desde la cuenta${si}</div>
        ${dia >= c.desde && cent && queda < 0 ? `<div class="aviso warn" style="margin-top:8px">Según la app no alcanza en <strong>${cual(c)}</strong>: quedaría − ${soles(-queda)}.</div>` : ''}`;
    }
    const corto = cual(c), de = esMio(c) ? 'tu' : 'su', suya = cual(c);
    if (dia < c.desde) return `<div class="aviso info">Es de antes de agregar <strong>${corto}</strong>: no cambia su saldo.</div>`;
    const cent = monto() || 0;
    if (!cent) return '';
    const queda = saldoCuenta(c, otros) + (tipo === 'Gasto' ? -cent : cent);
    if (queda < 0) return `<div class="aviso warn">Según la app no alcanza en <strong>${corto}</strong>: quedaría − ${soles(-queda)}. ${cuentas.some(x => madreDe(x, cuentas) === c) ? 'Si sacaste la plata de la alcancía, elige <strong>Alcancía</strong>.' : 'Puedes guardar igual y comprobar su saldo después.'}</div>`;
    return `<div class="aviso bien">${tipo === 'Gasto' ? `Baja de ${de}` : `Entra a ${de}`} <strong>${suya}</strong>: quedarán ${soles(queda)}.</div>`;
  }

  function pintar() {
    const gasto = tipo === 'Gasto';
    if (!api.hay || (!gasto && !cuentas.length)) { caja.innerHTML = ''; return; }
    const chip = (attr, texto, si) => `<button type="button" class="chip" role="radio" ${attr} aria-checked="${si}">${esc(texto)}</button>`;
    const actual = elegidas[tipo], t = tarjeta(), c = cuenta();
    const { fijas, otras } = formasDePago(cuentas), deOtras = !!c && otras.includes(c);
    const canales = gasto && c && leerClave(actual).canal !== (madre() ? '-' : 'plin') ? canalesDe(c, cuentas) : [];
    // Una forma que ya no se ofrece: se ve el nombre de la cuenta
    if (c && !deOtras && !fijas.some(x => esForma(x, actual))) fijas.push({ clave: actual, texto: conQue({ cuenta_id: c.id, canal: leerClave(actual).canal }, cuentas).corto });
    // Los movimientos anteriores siguen como estaban: "Efectivo o cuenta"
    const sinCuenta = gasto ? (!cuentas.length || (!nuevo && !inicial.cuenta_id && !inicial.tarjeta_id && !inicial.caja)) : true;
    caja.innerHTML = `
      <div class="campo"><span class="etiqueta" id="pgCon">${gasto ? (persona ? '¿Con qué pagó?' : '¿Con qué pagaste?') : '¿A dónde entró?'}</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgCon">
          ${gasto && sinCuenta ? chip('data-con=""', 'Efectivo o cuenta', actual === '') : ''}
          ${fijas.map(x => chip(`data-con="${esc(x.clave)}"`, x.texto, esForma(x, actual || ''))).join('')}
          ${gasto ? tarjetas.map(x => chip(`data-con="${esc(x.id)}"`, tarjetas.length > 1 ? x.nombre : 'Crédito', x.id === actual)).join('') : ''}
          ${gasto ? negocios.map(n => chip(`data-con="caja:${esc(n.id)}"`, `Plata de ${nombreCortoNegocio(n)}`, actual === `caja:${n.id}`)).join('') : ''}
          ${otras.length ? `<button type="button" class="chip${deOtras ? ' elegido' : ''}" data-otras aria-expanded="${verOtras}">${deOtras ? esc(c.nombre) : 'Otras cuentas…'}</button>` : ''}
          ${gasto ? '' : chip('data-con=""', 'Sin indicar', actual === '')}
        </div></div>
      ${otras.length && verOtras ? `<div class="lista" role="radiogroup" aria-label="Otra cuenta">${otras.map(x => `
        <button type="button" class="mov" role="radio" data-con="${esc(claveDe(x.id))}" aria-checked="${x === c}">${logoCuenta(x)}
          <span class="izq"><span class="desc" style="display:block">${esc(x.nombre)}</span><span class="meta" style="display:block">${tarjetaDeCuenta(x, cuentas) ? 'De tu tarjeta de débito' : 'Solo cuenta'}</span></span></button>`).join('')}</div>` : ''}
      ${t && estado.miembros.length > 1 ? `
      <div class="campo"><span class="etiqueta" id="pgQuien">¿Quién la usó?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgQuien">
          ${estado.miembros.map(m => chip(`data-quien="${esc(m.email)}"`, nombrePila(m), m.email === quien)).join('')}
        </div></div>` : ''}
      ${madre() ? `<div data-nota>${nota()}</div>` : ''}
      ${canales.length ? `
      <div class="campo"><span class="etiqueta" id="pgCanal">¿Cómo salió de la cuenta?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgCanal">
          ${canales.map(([k, n]) => chip(`data-canal="${k}"`, n, k === leerClave(actual).canal)).join('')}
        </div></div>` : ''}
      ${madre() ? '' : `<div data-nota>${nota()}</div>`}
      ${negocio() ? `
      <div class="campo"><span class="etiqueta" id="pgSalio">¿Cómo salió?</span>
        <div class="chips" role="radiogroup" aria-labelledby="pgSalio">
          ${chip('data-medio="efectivo"', 'Efectivo', medioCaja === 'efectivo')}${chip('data-medio="yape"', yapeDe(negocio()), medioCaja === 'yape')}
        </div></div>` : ''}
      ${t && alDolares ? '<button type="button" class="btn-texto" data-dolares style="align-self:flex-start">¿Fue en dólares?</button>' : ''}`;
  }
  const yapeDe = n => { const c = estado.cuentas.find(x => x.id === yapeActual(n)); return c ? nombreCuenta(c) : 'Yape'; };
  caja.classList.add('campo-pago');
  caja.addEventListener('click', e => {
    const con = e.target.closest('[data-con]'), medio = e.target.closest('[data-medio]'), q = e.target.closest('[data-quien]'), canal = e.target.closest('[data-canal]');
    if (e.target.closest('[data-dolares]')) { alDolares(); return; }
    if (e.target.closest('[data-otras]')) {
      verOtras = !verOtras;
      pintar();
      caja.querySelector('[data-otras]')?.focus({ preventScroll: true });
    } else if (con) {
      const x = formasDePago(cuentas).fijas.find(y => y.clave === con.dataset.con);
      // La cuenta y la alcancía: con el canal que ya tenían o el de la última vez
      if (x?.clase && tipo === 'Gasto') { if (!esForma(x, elegidas[tipo] || '')) { const c = cuentaDe(x.clave); elegidas[tipo] = claveDe(c.id, canalValido(c, '')); } }
      else elegidas[tipo] = con.dataset.con;
      verOtras = false;
      pintar();
      alCambiar(tarjeta());
      (caja.querySelector(`[data-con="${CSS.escape(con.dataset.con)}"]`) || caja.querySelector('[data-otras]'))?.focus({ preventScroll: true });
    } else if (canal) {
      elegidas[tipo] = claveDe(leerClave(elegidas[tipo]).cuenta_id, canal.dataset.canal);
      pintar();
      caja.querySelector(`[data-canal="${canal.dataset.canal}"]`)?.focus({ preventScroll: true });
    } else if (medio) {
      medioCaja = medio.dataset.medio;
      pintar();
      caja.querySelector(`[data-medio="${medioCaja}"]`)?.focus({ preventScroll: true });
    } else if (q) {
      quien = q.dataset.quien;
      pintar();
      caja.querySelector(`[data-quien="${CSS.escape(quien)}"]`)?.focus({ preventScroll: true });
    }
  });
  pintar();
  return api;
}
