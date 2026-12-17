/* Anotar por alguien de la casa que todavía no usa la app: agregar a la
   persona, cambiar su nombre y pasarle todo cuando ya tiene su usuario. */

import { postJSON } from '../api.js';
import { estado, guardarNegocio, borrarNegocio } from '../estado.js';
import { misPersonas, usuarioDe, anotadoPor, nombrePila } from '../personas.js';
import { sincronizar } from '../sync.js';
import { esc, normalizar } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';

const CLAVE = 'persona-despues';
const despues = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch { return []; } };
const cuantos = (n, una, varias) => `${n} ${n === 1 ? una : varias}`;

/** Crea a la persona o cambia su nombre. alGuardar(persona) */
export function abrirPersona(p = null, alGuardar = () => {}) {
  const { cuentas, movimientos } = p ? anotadoPor(p) : { cuentas: 0, movimientos: 0 };
  abrirHoja({
    titulo: p ? `Datos de ${nombrePila(p)}` : 'Anotar por otra persona',
    cuerpo: `
      <form id="fPer" novalidate autocomplete="off">
        ${p ? '' : '<p class="ayuda" style="text-align:left">Para alguien de la casa que todavía no usa la app. Tú anotas sus cuentas y gastos, y se los pasas cuando tenga su usuario.</p>'}
        <div class="campo"><label for="pNombre">Nombre</label>
          <input id="pNombre" class="entrada" maxlength="40" value="${esc(p?.nombre || '')}" placeholder="Ej: Ana" /></div>
        <div id="pErr" class="error-campo" aria-live="polite"></div>
      </form>`,
    pie: `<button type="submit" form="fPer" class="btn btn-primario btn-bloque">Guardar</button>
      ${p && !cuentas && !movimientos ? '<button type="button" class="btn-texto" id="pQuitar">Ya no anoto por esta persona</button>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      setTimeout(() => $('#pNombre').focus(), 280);
      $('#fPer').addEventListener('submit', async e => {
        e.preventDefault();
        const nombre = $('#pNombre').value.trim().replace(/\s+/g, ' ');
        const igual = x => normalizar(nombrePila(x)) === normalizar(nombrePila({ nombre }));
        if (!nombre) { $('#pErr').textContent = 'Escribe su nombre'; return; }
        if (!p && estado.miembros.some(igual)) { $('#pErr').textContent = `${nombrePila({ nombre })} ya tiene usuario: puede anotar lo suyo desde su celular`; return; }
        if (estado.personas.some(x => x.id !== p?.id && igual(x))) { $('#pErr').textContent = 'Ya agregaste a alguien con ese nombre'; return; }
        const fila = await guardarNegocio('personas', { ...(p ? { id: p.id } : {}), nombre });
        cerrarHojaYVolver();
        alGuardar(fila);
        if (!p) aviso(`Ya puedes anotar por ${nombrePila(fila)}`);
      });
      $('#pQuitar')?.addEventListener('click', async () => {
        await borrarNegocio('personas', p.id);
        cerrarHojaYVolver();
        aviso(`Ya no anotas por ${nombrePila(p)}`, { accion: 'Deshacer', ms: 8000, alAccion: () => guardarNegocio('personas', p) });
      });
    },
  });
}

/** "Ana ya tiene usuario": se ofrece pasarle todo. siempre: aunque se haya dicho "Todavía no". */
export function htmlPasar({ id = '', siempre = false } = {}) {
  return misPersonas().filter(p => !id || p.id === id).map(p => {
    const m = usuarioDe(p);
    if (!m || (!siempre && despues().includes(p.id))) return '';
    const n = anotadoPor(p), nombre = esc(nombrePila(p));
    const que = [cuantos(n.cuentas, 'cuenta', 'cuentas'), cuantos(n.movimientos, 'movimiento', 'movimientos')].join(' y ');
    return `
      <section class="pasar" data-pasar="${esc(p.id)}">
        <div class="card pasar-cab"><span class="avatar persona" aria-hidden="true">${nombre.charAt(0)}</span>
          <div><p class="t">${nombre} ya tiene usuario</p><p class="d">${que} anotados por ti</p></div></div>
        <button type="button" class="btn btn-primario btn-bloque" data-si>Pasarle todo a ${nombre}</button>
        ${siempre ? '' : '<button type="button" class="btn btn-borde btn-bloque" data-luego>Todavía no</button>'}
        <p class="ayuda tj-nota">No se pierde nada. Desde ahí, cada quien corrige lo suyo.</p>
      </section>`;
  }).join('');
}
export function conectarPasar(cont) {
  cont.querySelectorAll('[data-pasar]').forEach(s => {
    const p = estado.personas.find(x => x.id === s.dataset.pasar);
    s.querySelector('[data-luego]')?.addEventListener('click', () => {
      try { localStorage.setItem(CLAVE, JSON.stringify([...new Set([...despues(), p.id])])); } catch { /* sin almacenamiento */ }
      s.remove();
      aviso(`Cuando quieras, está en Más » Cuentas y tarjetas » ${nombrePila(p)}`, { ms: 6000 });
    });
    s.querySelector('[data-si]').addEventListener('click', () => confirmar(p));
  });
}

function confirmar(p) {
  const m = usuarioDe(p), nombre = nombrePila(p), n = anotadoPor(p);
  abrirHoja({
    titulo: `Pasarle todo a ${nombre}`,
    cuerpo: `
      <div class="cuenta-bloque">
        <div><span>Usuario</span><strong>${esc(m.nombre)}</strong></div>
        <div><span>Cuentas</span><strong>${n.cuentas}</strong></div>
        <div><span>Movimientos</span><strong>${n.movimientos}</strong></div>
      </div>
      <p class="ayuda" style="text-align:left">Sus saldos quedan iguales. Después solo ${esc(nombre)} podrá corregir sus cuentas, desde su celular. No se puede deshacer.</p>
      <div id="pErr" class="error-campo" aria-live="polite"></div>`,
    pie: `<button type="button" class="btn btn-primario btn-bloque" id="pSi">Sí, pasarle todo</button>`,
    alMontar: hoja => hoja.querySelector('#pSi').addEventListener('click', async e => {
      const b = e.currentTarget, err = t => { hoja.querySelector('#pErr').textContent = t; b.disabled = false; };
      b.disabled = true;
      try {
        // Lo que falta enviar tiene que llegar antes: si no, quedaría a nombre de quien lo anotó
        await sincronizar();
        if (estado.pendientes.size) return err('Todavía hay cambios por enviar. Revisa tu conexión e inténtalo de nuevo.');
        await postJSON('/api/personas/pasar', { persona_id: p.id, email: m.email });
        await sincronizar();
        cerrarHojaYVolver();
        aviso(`Listo: ahora es de ${nombre}`);
      } catch (x) {
        console.error(x);
        err(navigator.onLine ? 'No se pudo pasar. Inténtalo de nuevo.' : 'Necesitas conexión para pasarlo.');
      }
    }),
  });
}
