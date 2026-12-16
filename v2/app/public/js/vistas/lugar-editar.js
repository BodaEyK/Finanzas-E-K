/* ============================================================
   Editar un lugar (o ponerle nombre a un punto sin nombre):
   nombre, referencia, ícono y su punto en el mapa.
   Al mover el punto, los gastos hechos ahí se mueven con él; las rutas
   guardan el lugar, no el punto, así que se dibujan solas en el nuevo.
   ============================================================ */

import { estado, guardarJuntos } from '../estado.js';
import { distancia, ICONOS_LUGAR } from '../lugares.js';
import { crearLugar } from '../lugar-acciones.js';
import { buscarDireccion } from '../ubicacion.js';
import { crearMapa, GOTA } from '../mapa-base.js';
import { esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { crearSelectorMapa, metros } from './lugar-mapa.js';

const MOVIDO = 5;   // metros: menos que esto es el mismo punto
const plural = (n, una, varias) => n === 1 ? `su ${una}` : `sus ${n} ${varias}`;
const gastosDe = id => estado.transacciones.filter(t => t.lugar_id === id);

/** Qué se mueve junto con el lugar, en una frase. */
function textoMovido(lugar, m) {
  const g = gastosDe(lugar.id).length, r = estado.rutas.filter(x => x.puntos.includes(lugar.id)).length;
  const partes = [g && plural(g, 'gasto', 'gastos'), r && plural(r, 'ruta', 'rutas')].filter(Boolean).join(' y ');
  const frase = partes && `${partes.charAt(0).toUpperCase()}${partes.slice(1)} ${g + r === 1 ? 'pasa' : 'pasan'} al punto nuevo. Los montos no cambian.`;
  return `<strong>Se moverá ${metros(m)}.</strong> ${frase || ''}`;
}

/** Guarda el lugar y mueve sus gastos, todo junto. Devuelve cómo deshacerlo. */
async function guardarMovido(lugar, cambios) {
  const gastos = gastosDe(lugar.id);
  const antes = [{ tabla: 'lugares', datos: { ...lugar } }, ...gastos.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lat: t.lat, lng: t.lng } }))];
  await guardarJuntos([{ tabla: 'lugares', datos: { ...lugar, ...cambios } },
    ...gastos.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lat: cambios.lat, lng: cambios.lng } }))]);
  // Un gasto que después se borró o se cambió de lugar ya no se toca
  return () => guardarJuntos(antes.filter(a => a.tabla === 'lugares' || gastosDe(lugar.id).some(t => t.id === a.datos.id)));
}

/**
 * lugar: el guardado que se edita. punto: { lat, lng, icono, movs } de un sitio sin nombre.
 * alGuardar(lugar, movido)
 */
export async function abrirLugar({ lugar = null, punto = null, alGuardar = () => {} }) {
  const base = lugar || punto;
  const sugerido = lugar ? { nombre: lugar.nombre, direccion: lugar.direccion } : await buscarDireccion(punto.lat, punto.lng);
  let icono = base.icono || '', sitio = { lat: base.lat, lng: base.lng, direccion: sugerido.direccion || '' };
  let mapa = null, selector = null, buscando = null, abierta = true;
  const iconos = icono && !ICONOS_LUGAR.includes(icono) ? [icono, ...ICONOS_LUGAR] : ICONOS_LUGAR;

  abrirHoja({
    titulo: lugar ? 'Editar lugar' : 'Ponerle nombre',
    cuerpo: `
      <div class="lg-form" id="lgForm">
        <div class="campo">
          <label for="lgNombre">Nombre del lugar</label>
          <input id="lgNombre" class="entrada" maxlength="60" placeholder="Ej: Plaza Vea, Mercado Central" value="${esc(sugerido.nombre || '')}" />
          <div id="eLg" class="error-campo" aria-live="polite"></div>
        </div>
        <div class="campo">
          <label for="lgRef">Referencia <span class="ayuda">(opcional)</span></label>
          <input id="lgRef" class="entrada" maxlength="120" placeholder="Ej: al costado de la botica" value="${esc(lugar?.referencia || '')}" />
        </div>
        ${lugar ? `
          <div class="campo">
            <span class="etiqueta">Ubicación</span>
            <div class="vj-mapa lg-mapa" id="lgMapa"></div>
            <p class="ayuda lg-dir" id="lgDir"></p>
            <div class="aviso bien" id="lgMovido" aria-live="polite" hidden></div>
            <button type="button" class="btn btn-borde btn-bloque" id="lgMover">Cambiar ubicación</button>
          </div>` : ''}
        <div class="campo">
          <span class="etiqueta">Ícono</span>
          <div class="lg-iconos" role="radiogroup" aria-label="Ícono">${iconos.map(i => `<button type="button" role="radio" data-ico="${i}" aria-label="Ícono ${i}" aria-checked="${i === icono}">${i}</button>`).join('')}</div>
        </div>
        ${lugar ? '' : `${sugerido.direccion ? `<p class="ayuda">📍 ${esc(sugerido.direccion)}</p>` : ''}
          <p class="ayuda">La próxima vez que gastes cerca de aquí, la app lo reconocerá sola.</p>`}
      </div>
      <div class="lg-sitio" id="lgSitio" hidden></div>`,
    pie: '<button type="button" class="btn btn-primario btn-bloque" id="lgGuardar">Guardar lugar</button>',
    alCerrar: () => { abierta = false; selector?.cerrar(); mapa?.remove(); mapa = null; },
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s), titulo = $('#hoja-titulo'), cuerpo = $('.hoja-cuerpo');
      const recorrido = () => lugar ? distancia(lugar, sitio) : 0;

      async function pintarSitio() {
        const m = recorrido(), movido = $('#lgMovido');
        $('#lgDir').textContent = sitio.direccion;
        movido.hidden = m < MOVIDO;
        if (m >= MOVIDO) movido.innerHTML = textoMovido(lugar, m);
        try {
          if (!mapa) {
            const r = await crearMapa($('#lgMapa'), { centro: sitio, zoom: 16, interactivo: false });
            if (!abierta) { r.mapa.remove(); return; }
            mapa = r.mapa;
            $('#lgMapa').insertAdjacentHTML('beforeend', `<span class="lg-pin" aria-hidden="true">${GOTA}</span>`);
          }
          mapa.invalidateSize({ animate: false });
          mapa.setView([sitio.lat, sitio.lng], 16, { animate: false });
        } catch (e) { console.warn('Mapa del lugar:', e); $('#lgMapa').innerHTML = '<p class="ayuda mg-sinmapa">No se pudo cargar el mapa. Revisa tu conexión.</p>'; }
      }

      /** Pasa entre el formulario y el mapa para elegir el punto. */
      function moviendo(si) {
        $('#lgForm').hidden = si; $('#lgSitio').hidden = !si; $('.hoja-pie').hidden = si;
        titulo.textContent = si ? 'Cambiar ubicación' : 'Editar lugar';
        cuerpo.scrollTop = 0;
        if (si) return;
        selector?.cerrar(); selector = null; $('#lgSitio').replaceChildren();
        pintarSitio();
        $('#lgMover').scrollIntoView({ block: 'center' });
        $('#lgMover').focus({ preventScroll: true });
      }

      $('#lgMover')?.addEventListener('click', () => {
        selector = crearSelectorMapa({
          punto: () => sitio, antes: lugar, guardados: false,
          alElegir: p => {
            sitio = { lat: p.lat, lng: p.lng, direccion: p.direccion || '' };
            const mio = sitio;
            buscando = mio.direccion ? null : buscarDireccion(mio.lat, mio.lng).then(d => {
              mio.direccion = d?.direccion || '';
              if (abierta && mio === sitio) $('#lgDir').textContent = mio.direccion;
            }).catch(() => {});
            moviendo(false);
          },
        });
        const nota = document.createElement('p');
        nota.className = 'mg-nota';
        nota.textContent = 'Mueve el mapa hasta dejar el pin encima del sitio correcto. El círculo marca dónde estaba antes.';
        const volver = document.createElement('button');
        volver.type = 'button'; volver.className = 'btn btn-texto btn-bloque'; volver.textContent = 'Dejarlo como estaba';
        volver.addEventListener('click', () => moviendo(false));
        $('#lgSitio').replaceChildren(selector.el, nota, volver);
        moviendo(true);
        selector.abrir();
      });

      $('.lg-iconos').addEventListener('click', e => {
        const b = e.target.closest('[data-ico]');
        if (!b) return;
        icono = b.dataset.ico;
        hoja.querySelectorAll('[data-ico]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      });

      $('#lgGuardar').addEventListener('click', async e => {
        const btn = e.currentTarget, nombre = $('#lgNombre').value.trim(), referencia = $('#lgRef').value.trim();
        if (!nombre) { $('#eLg').textContent = 'Escribe un nombre'; $('#lgNombre').focus(); return; }
        btn.disabled = true;
        try {
          if (lugar) {
            const actual = estado.lugares.find(l => l.id === lugar.id) || lugar, movido = recorrido() >= MOVIDO;
            if (movido) {
              // La dirección nueva puede estar llegando: se espera un momento, sin trabar el guardado
              if (buscando) await Promise.race([buscando, new Promise(r => setTimeout(r, 2000))]);
              const deshacer = await guardarMovido(actual, { nombre, icono, referencia, lat: sitio.lat, lng: sitio.lng, direccion: sitio.direccion.slice(0, 120) });
              cerrarHojaYVolver();
              aviso(`Ubicación de ${nombre} cambiada`, { accion: 'Deshacer', ms: 8000, alAccion: deshacer });
            } else {
              await guardarJuntos([{ tabla: 'lugares', datos: { ...actual, nombre, icono, referencia } }]);
              cerrarHojaYVolver();
              aviso('Lugar guardado');
            }
            alGuardar(actual, movido);
          } else {
            const nuevo = await crearLugar({ nombre, icono, ...sitio, referencia });
            const sueltos = punto.movs.filter(t => t.lugar_id !== nuevo.id);
            if (sueltos.length) await guardarJuntos(sueltos.map(t => ({ tabla: 'transacciones', datos: { id: t.id, lugar_id: nuevo.id } })));
            cerrarHojaYVolver();
            aviso('Lugar guardado');
            alGuardar(nuevo, false);
          }
        } catch (x) {
          console.error(x);
          btn.disabled = false;
          aviso('No se pudo guardar el lugar');
        }
      });

      if (lugar) pintarSitio();
    },
  });
}
