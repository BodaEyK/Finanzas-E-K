/* Cobrar un fiado por WhatsApp y los datos del negocio (su Yape).
   La app no envía nada: abre WhatsApp con el mensaje listo. */

import { estado, guardarNegocio } from '../estado.js';
import { datosNegocio } from '../negocio.js';
import { esc } from '../formato.js';
import { icono } from '../iconos.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { deudaCliente, mensajeCobro, mensajeHistorial, enlaceWhatsApp, celularTexto } from '../cobro.js';
import { htmlSegmento, conectarSegmento } from './negocio-comun.js';
import { yapeActual } from '../negocio.js';
import { esMio, nombreCuenta } from '../personas.js';
import { logoCuenta } from './plastico.js';

/** Icono de WhatsApp (globo de chat). */
export const icoWhatsApp = (t = 18) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21l1.65-3.8A9 9 0 1 1 8.4 20.3L3 21"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/></svg>`;

/** Campo de celular con +51 fijo (9 dígitos). */
export const htmlCelular = (id, etiqueta, valor = '') => `
  <div class="campo"><label for="${id}">${esc(etiqueta)}</label>
    <div class="celular"><span>+51</span><input id="${id}" class="entrada" inputmode="numeric" autocomplete="off" maxlength="11"
      placeholder="9__ ___ ___" value="${esc(celularTexto(valor))}" /></div></div>`;

/** Lee un campo de celular: '' (vacío), los 9 dígitos, o null si no es válido. */
export function leerCelular(input) {
  const n = (input?.value || '').replace(/\D/g, '');
  if (!n) return '';
  return /^9\d{8}$/.test(n) ? n : null;
}

/* ---------- Cobrar por WhatsApp ---------- */
export function abrirCobroWhatsApp(negocioId, clienteId) {
  const negocio = estado.negocios.find(n => n.id === negocioId);
  const cliente = estado.neg_clientes.find(c => c.id === clienteId);
  if (!negocio || !cliente) return;
  const deuda = deudaCliente(datosNegocio(estado, negocioId), clienteId);
  const f = { tono: 'amable', detalle: true };
  const texto = () => mensajeCobro({ cliente, negocio, deuda, ...f });
  const tel = cliente.telefono || '';

  abrirHoja({
    titulo: 'Cobrar por WhatsApp',
    cuerpo: `
      <div class="wa-para"><span>Para <strong>${esc(cliente.nombre)}</strong></span>
        <span class="c-muted">${tel ? '+51 ' + esc(celularTexto(tel)) : 'sin celular'}</span></div>
      ${tel ? '' : `<p class="aviso-ambar">${esc(cliente.nombre)} no tiene celular guardado. Al abrir WhatsApp eliges su chat, o agrega su número aquí.</p>
        ${htmlCelular('wTel', `Celular de ${cliente.nombre}`)}`}
      <div class="campo"><span class="etiqueta">Tono</span>
        ${htmlSegmento('wTono', 'Tono del mensaje', [['amable', 'Amable'], ['recordatorio', 'Recordatorio'], ['monto', 'Solo el monto']], f.tono)}</div>
      <div class="campo"><label for="wTexto">Mensaje</label>
        <textarea id="wTexto" class="wa-burbuja" rows="11" maxlength="1500">${esc(texto())}</textarea></div>
      <label class="opcion" id="wDetalleFila"><span><span class="nombre">Incluir el detalle de lo fiado</span></span>
        <input type="checkbox" class="interruptor" id="wDetalle" checked /></label>
      ${negocio.yape_numero ? '' : `<p class="ayuda">Para que el mensaje lleve tu número de Yape, agrégalo en <strong>Datos del negocio</strong> (lápiz junto al nombre).</p>`}
      <p id="wErr" class="msg-error" role="alert"></p>`,
    pie: `
      <button type="button" class="btn btn-whatsapp btn-bloque" id="wAbrir">${icoWhatsApp(20)}Abrir WhatsApp</button>
      <p class="ayuda" style="text-align:center;margin:4px 0 0">La app no envía nada sola: se abre el chat con el mensaje listo y tú lo envías.</p>`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const rehacer = () => {
        $('#wTexto').value = texto();
        $('#wDetalleFila').hidden = f.tono === 'monto';
      };
      conectarSegmento(hoja, 'wTono', v => { f.tono = v; rehacer(); });
      $('#wDetalle').addEventListener('change', e => { f.detalle = e.target.checked; rehacer(); });
      $('#wAbrir').addEventListener('click', async () => {
        let numero = tel;
        if (!tel) {
          const nuevo = leerCelular($('#wTel'));
          if (nuevo === null) { $('#wErr').textContent = 'El celular debe tener 9 dígitos y empezar con 9.'; return; }
          if (nuevo) {
            await guardarNegocio('neg_clientes', { id: cliente.id, telefono: nuevo });
            numero = nuevo;
          }
        }
        const mensaje = $('#wTexto').value.trim();
        if (!mensaje) { $('#wErr').textContent = 'Escribe el mensaje.'; return; }
        window.open(enlaceWhatsApp(numero, mensaje), '_blank', 'noopener');
        cerrarHojaYVolver();
        if (numero && !tel) aviso(`Celular de ${cliente.nombre} guardado`);
      });
    },
  });
}

/* ---------- Enviarle su historial ---------- */
export function abrirHistorialWhatsApp(negocioId, clienteId) {
  const negocio = estado.negocios.find(n => n.id === negocioId);
  const cliente = estado.neg_clientes.find(c => c.id === clienteId);
  if (!negocio || !cliente) return;
  const tel = cliente.telefono || '';
  abrirHoja({
    titulo: 'Enviar historial',
    cuerpo: `
      <div class="wa-para"><span>Para <strong>${esc(cliente.nombre)}</strong></span>
        <span class="c-muted">${tel ? '+51 ' + esc(celularTexto(tel)) : 'sin celular'}</span></div>
      ${tel ? '' : '<p class="ayuda" style="text-align:left;margin:0 4px">Al abrir WhatsApp eliges su chat.</p>'}
      <div class="campo"><label for="hTexto">Mensaje</label>
        <textarea id="hTexto" class="wa-burbuja" rows="13" maxlength="4000">${esc(mensajeHistorial({ cliente, negocio, d: datosNegocio(estado, negocioId) }))}</textarea></div>
      <p id="hErr" class="msg-error" role="alert"></p>`,
    pie: `
      <button type="button" class="btn btn-whatsapp btn-bloque" id="hAbrir">${icoWhatsApp(20)}Abrir WhatsApp</button>
      <p class="ayuda" style="text-align:center;margin:4px 0 0">La app solo prepara el texto. Tú eliges el chat y lo envías, igual que al cobrar.</p>`,
    alMontar: hoja => hoja.querySelector('#hAbrir').addEventListener('click', () => {
      const mensaje = hoja.querySelector('#hTexto').value.trim();
      if (!mensaje) { hoja.querySelector('#hErr').textContent = 'Escribe el mensaje.'; return; }
      window.open(enlaceWhatsApp(tel, mensaje), '_blank', 'noopener');
      cerrarHojaYVolver();
    }),
  });
}

/* ---------- Datos del negocio ---------- */
export function abrirDatosNegocio(negocio) {
  const yapes = estado.cuentas.filter(c => !c.archivado && c.banco === 'yape').sort((a, b) => esMio(a) - esMio(b));
  let elegida = yapeActual(negocio);
  const htmlYapes = () => yapes.map(c => `
    <button type="button" class="mov" role="radio" data-yape="${esc(c.id)}" aria-checked="${c.id === elegida}">${logoCuenta(c)}
      <span class="izq"><span class="desc" style="display:block">${esc(esMio(c) ? 'Mi Yape' : nombreCuenta(c))}</span><span class="meta" style="display:block">${c.id === elegida ? 'Elegido' : elegida ? 'Solo si cambian' : 'Tócalo para elegirlo'}</span></span>
      <span class="der c-ingreso">${c.id === elegida ? icono.check(18) : ''}</span></button>`).join('');
  abrirHoja({
    titulo: 'Datos del negocio',
    cuerpo: `
      <form id="fDatos" novalidate>
        <p class="ayuda" style="margin:0 2px 12px">${esc(negocio.nombre)}</p>
        <div class="dos-col">
          ${htmlCelular('dYape', 'Yape del negocio', negocio.yape_numero)}
          <div class="campo"><label for="dYapeNombre">A nombre de</label>
            <input id="dYapeNombre" class="entrada" maxlength="40" autocomplete="off" value="${esc(negocio.yape_nombre || '')}" placeholder="Como sale en Yape" /></div>
        </div>
        <p class="ayuda" style="margin:0 2px">Se guarda una vez y sale en todos los mensajes de cobro por WhatsApp.</p>
        <div class="campo" style="margin-top:14px"><span class="etiqueta" id="dYapeEt">¿A qué Yape entran las ventas?</span>
          ${yapes.length ? `<div class="lista" id="dYapes" role="radiogroup" aria-labelledby="dYapeEt">${htmlYapes()}</div>
            <p class="ayuda" style="margin:8px 2px 0">Cada venta o cobro por Yape sube ese saldo, y cada vuelto por Yape lo baja.</p>`
            : '<p class="ayuda" style="margin:0 2px">Primero agrega ese Yape en <strong>Más » Cuentas y tarjetas</strong>.</p>'}</div>
        <p id="dErr" class="msg-error" role="alert"></p>
      </form>`,
    pie: '<button type="submit" form="fDatos" class="btn btn-primario btn-bloque">Guardar</button>',
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      $('#dYapes')?.addEventListener('click', e => {
        const b = e.target.closest('[data-yape]');
        if (!b) return;
        elegida = b.dataset.yape === elegida ? '' : b.dataset.yape;
        $('#dYapes').innerHTML = htmlYapes();
        $(`[data-yape="${CSS.escape(b.dataset.yape)}"]`).focus({ preventScroll: true });
      });
      $('#fDatos').addEventListener('submit', async e => {
        e.preventDefault();
        const numero = leerCelular($('#dYape'));
        if (numero === null) { $('#dErr').textContent = 'El Yape debe tener 9 dígitos y empezar con 9.'; return; }
        const nombre = $('#dYapeNombre').value.trim().replace(/\s+/g, ' ');
        await guardarNegocio('negocios', { id: negocio.id, yape_numero: numero, yape_nombre: numero ? nombre : '',
          // Vale desde ahora: lo anterior ya está en el saldo que se escribió en esa cuenta
          ...(elegida === yapeActual(negocio) ? {} : { yape_cuentas: [...(negocio.yape_cuentas || []), { cuenta_id: elegida, desde: new Date().toISOString() }].slice(-50) }) });
        cerrarHojaYVolver();
        aviso('Datos del negocio guardados');
      });
    },
  });
}
