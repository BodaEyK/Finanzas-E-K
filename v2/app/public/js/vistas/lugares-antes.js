/* ============================================================
   Lugar para los gastos de antes: los que se repiten se arreglan
   de una vez. Se elige el lugar, se revisa la lista y se guarda.
   ============================================================ */

import { estado, guardarJuntos } from '../estado.js';
import { gruposSinLugar, avanceLugares, EMOJI_CATEGORIA, SIN_LUGAR } from '../lugares.js';
import { soles, esc, fechaCorta, hoyISO } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { montarCampoLugar } from './lugar-campo.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const VISIBLES = 8;
const luego = fn => { cerrarHojaYVolver(); setTimeout(fn, 300); };
const mes = f => `${MESES[Number(f.slice(5, 7)) - 1]}${f.slice(0, 4) === hoyISO().slice(0, 4) ? '' : ` de ${f.slice(0, 4)}`}`;
export const cuantos = g => `${g.movs.length} gastos${g.desde.slice(0, 7) === g.hasta.slice(0, 7) ? ` en ${mes(g.desde)}` : `, de ${mes(g.desde)} a ${mes(g.hasta)}`}`;

/** Guarda el cambio de lugar en varios gastos a la vez, con Deshacer. */
async function cambiarLugar(movs, ubicacion, texto) {
  const antes = movs.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lat: t.lat ?? '', lng: t.lng ?? '', lugar_id: t.lugar_id ?? '' } }));
  await guardarJuntos(movs.map(t => ({ tabla: 'transacciones', datos: { id: t.id, ...ubicacion } })));
  aviso(texto, { accion: 'Deshacer', ms: 8000, alAccion: async () => {
    await guardarJuntos(antes.filter(a => estado.transacciones.some(t => t.id === a.datos.id)));
    if (document.querySelector('.la-avance')) luego(abrirLugaresDeAntes);   // la lista abierta vuelve a mostrar el grupo
  } });
}

export function abrirLugaresDeAntes(todos = false) {
  const grupos = gruposSinLugar(estado.transacciones), { con, de } = avanceLugares(estado.transacciones);
  const visibles = todos === true ? grupos : grupos.slice(0, VISIBLES);
  abrirHoja({
    titulo: 'Lugar para los de antes',
    cuerpo: `
      <section class="card la-avance"><p class="meta">Gastos con lugar</p><p class="cifra">${con} de ${de}</p>
        <div class="barra"><span style="width:${de ? con / de * 100 : 0}%"></span></div></section>
      ${visibles.map((g, i) => `
        <section class="card rv" data-i="${i}">
          <div class="rv-cab"><span class="la-ico" aria-hidden="true">${EMOJI_CATEGORIA[g.categoria] || '📍'}</span>
            <div><p class="t">${esc(g.nombre)}</p><p class="d">${cuantos(g)}</p></div><strong>${soles(g.total)}</strong></div>
          <div class="rv-botones"><button type="button" class="btn btn-primario" data-elegir>Elegir el lugar</button>
            <button type="button" class="btn btn-borde" data-sin>No tiene lugar</button></div>
        </section>`).join('') || '<p class="ayuda">No quedan gastos repetidos sin lugar. A los demás se les pone al abrirlos.</p>'}
      ${grupos.length > visibles.length ? `<button type="button" class="btn btn-texto" data-mas>Ver los ${grupos.length} grupos</button>` : ''}
      ${grupos.length ? `<div class="aviso bien">Eliges el lugar una sola vez y se pone en todo el grupo. Antes de guardar ves la lista y puedes quitar alguno. <strong>Se puede deshacer.</strong></div>
      <p class="ayuda">“No tiene lugar” es para planes de teléfono, suscripciones y pagos por internet.</p>` : ''}`,
    alMontar: hoja => {
      const grupo = b => visibles[Number(b.closest('[data-i]').dataset.i)];
      hoja.querySelectorAll('[data-elegir]').forEach(b => b.addEventListener('click', () => luego(() => abrirGrupo(grupo(b)))));
      hoja.querySelectorAll('[data-sin]').forEach(b => b.addEventListener('click', async () => {
        const g = grupo(b);
        b.disabled = true;
        await cambiarLugar(g.movs, { lat: '', lng: '', lugar_id: SIN_LUGAR }, `“${g.nombre}” queda sin lugar`);
        luego(() => abrirLugaresDeAntes(todos));
      }));
      hoja.querySelector('[data-mas]')?.addEventListener('click', () => luego(() => abrirLugaresDeAntes(true)));
    },
  });
}

/** El lugar del grupo y sus gastos, todos marcados. */
function abrirGrupo(g) {
  let campo;
  abrirListaDeGastos(g, {
    cabecera: '<div class="campo"><span class="etiqueta">Lugar</span><div id="laLugar"></div></div>',
    etiqueta: 'Gastos de este lugar', boton: n => n === 1 ? 'Poner en 1 gasto' : `Poner en ${n} gastos`, error: 'No se pudo guardar el lugar',
    alMontar: hoja => { campo = montarCampoLugar(hoja.querySelector('#laLugar'), { buscar: false, abierto: true, sinTit: 'Elige el lugar', sinSub: 'Se pondrá en todos los marcados.' }); },
    guardar: async movs => {
      const ubicacion = await campo.valor(g.categoria);
      if (!ubicacion) return 'Primero elige el lugar';
      await cambiarLugar(movs, ubicacion, `Lugar puesto en ${movs.length} gasto${movs.length === 1 ? '' : 's'}`);
      luego(() => abrirLugaresDeAntes());
    },
  });
}

/**
 * Gastos de un grupo para marcar a cuáles se les aplica un cambio.
 * cabecera: qué se les pone · boton(n): texto · guardar(movs): guarda y cierra; si devuelve un texto, es el error.
 */
export function abrirListaDeGastos(g, { cabecera, etiqueta, boton, guardar, alMontar = () => {}, error = 'No se pudo guardar' }) {
  const fuera = new Set();
  abrirHoja({
    titulo: g.nombre,
    cuerpo: `
      ${cabecera}<div class="error-campo" id="laErr" aria-live="polite"></div>
      <div class="campo"><span class="etiqueta">${etiqueta}</span>
        <div class="lista">${g.movs.map(t => `
          <button type="button" class="mov" role="checkbox" aria-checked="true" data-tx="${esc(t.id)}">
            <span class="casilla" aria-hidden="true">${icono.check(15)}</span>
            <span class="izq"><span class="desc" style="display:block">${esc(t.descripcion)}</span><span class="meta" style="display:block">${esc(fechaCorta(t.fecha))}</span></span>
            <span class="der"><span class="monto">${soles(t.monto_cent)}</span></span></button>`).join('')}</div></div>`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" id="laGuardar"></button>',
    alMontar: hoja => {
      const btn = hoja.querySelector('#laGuardar'), err = hoja.querySelector('#laErr');
      alMontar(hoja);
      const pintar = () => { const n = g.movs.length - fuera.size; btn.textContent = boton(n); btn.disabled = !n; };
      pintar();
      hoja.querySelectorAll('[data-tx]').forEach(b => b.addEventListener('click', () => {
        const si = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(si));
        if (si) fuera.delete(b.dataset.tx); else fuera.add(b.dataset.tx);
        pintar();
      }));
      btn.addEventListener('click', async () => {
        btn.disabled = true; err.textContent = '';
        try {
          const mal = await guardar(g.movs.filter(t => !fuera.has(t.id)));
          if (mal) { err.textContent = mal; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        } catch (e) {
          console.error(e);
          err.textContent = error;
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}
