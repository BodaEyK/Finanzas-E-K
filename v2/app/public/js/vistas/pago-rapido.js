/* ============================================================
   Anotar un pago recién hecho, desde la notificación del celular.
   Llega lleno: monto, categoría de la última vez y dónde estás.
   ============================================================ */

import { estado } from '../estado.js';
import { porRevisar, categoriaHabitual } from '../revisar.js';
import { esMiNombre } from '../constancia.js';
import { categoriasDe } from '../categorias.js';
import { categoriasFrecuentes } from '../calculos.js';
import { centimosATexto, soles, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, hayHojaAbierta, aviso } from '../ui.js';
import { montarCampoLugar } from './lugar-campo.js';
import { filaRuta } from './viaje-campo.js';
import { ubicacionActual, puedeUbicar } from '../ubicacion.js';
import { lugarEn } from '../lugares.js';
import { montarViajeNuevo, crearMotivo, diferencia } from './origen-viaje.js';
import { MEDIOS, OTRO_SITIO, ordenarRutas, proponerRutas, escribirViaje, nombreRuta } from '../rutas.js';
import { hoyISO } from '../formato.js';
import { icono } from '../iconos.js';
import { guardarDirecto, faltaPlata, responderAlcancia, textoFalta, MINUTOS_AQUI, APP } from './por-revisar.js';

/** id: el aviso que se tocó en la barra de notificaciones. */
export function abrirPagoRapido(id) {
  if (hayHojaAbierta()) { aviso('Termina lo que tienes abierto: el pago te espera en “Por revisar”', { ms: 7000 }); return; }
  if (estado.avisos_vistos.some(v => v.id === id && v.resultado !== 'espera')) { aviso('Ese pago ya está anotado'); return; }
  const x = porRevisar().find(y => y.tipo === 'pago' && y.aviso.id === id);
  // En dólares, entre cuentas propias o quizá ya anotado: se decide en "Por revisar"
  if (!x || x.pago.sentido !== 'salio' || x.pago.usd || x.repetido || esMiNombre(x.pago.quien, estado.usuario?.nombre)) {
    location.hash = '#/revisar';
    return;
  }
  abrir(x);
}

function abrir(x) {
  const { pago } = x, medio = pago.canal || APP[x.app] || '';
  const habitual = categoriaHabitual(pago.quien, 'Gasto');
  const frecuentes = categoriasFrecuentes(estado.transacciones, 'Gasto', categoriasDe('Gasto')).filter(c => c !== habitual);
  const f = { categoria: habitual || null, todas: false };
  const falta = faltaPlata(x);
  let salio = null;   // ¿de la alcancía? null = todavía no lo dice
  const yaPaso = Date.now() - Date.parse(x.aviso.recibido_en) > MINUTOS_AQUI * 60_000;

  abrirHoja({
    titulo: pago.quien ? `${medio || 'Pago'} a ${pago.quien}` : `Pago con ${medio || 'tu cuenta'}`,
    cuerpo: `
      <div class="monto-grande"><span aria-hidden="true">S/</span><output class="pr-monto" aria-label="Monto">${centimosATexto(pago.cent)}</output></div>
      ${falta ? `<div class="campo"><div class="aviso warn">${textoFalta(falta)}</div>
        <div class="chips" id="prAlc" role="radiogroup" aria-label="¿Sacaste la plata de la alcancía?"><button type="button" class="chip" role="radio" aria-checked="false" data-alc="1">Sí, de la alcancía</button><button type="button" class="chip" role="radio" aria-checked="false" data-alc="">No, ya estaba</button></div>
        <div id="prErrAlc" class="error-campo" aria-live="polite"></div></div>` : ''}
      <div id="prViaje" class="pr-viaje" hidden></div>
      <div id="prNormal" class="pr-normal">
      ${pago.quien ? '' : `<div class="campo" id="prQueCampo"><label for="prQue">¿En qué fue?</label>
        <input id="prQue" class="entrada" maxlength="120" placeholder="Ej: Almuerzo" autocomplete="off" />
        <div id="prErrQue" class="error-campo" aria-live="polite"></div>
        ${x.app === 'sip' ? '<p class="ayuda" style="text-align:left">Sip no avisa a quién pagaste. Si prefieres, comparte el voucher y se llena solo.</p>' : ''}</div>`}
      <div class="campo"><div class="chips" id="prCats" role="radiogroup" aria-label="Categoría"></div>
        <div id="prErrCat" class="error-campo" aria-live="polite"></div></div>
      <div id="prOrigen" class="ov" hidden></div>
      <div id="prLugar"></div>
      </div>
      <button type="button" class="btn btn-primario btn-bloque" id="prGuardar">Guardar</button>
      ${yaPaso ? '<p class="ayuda" id="prYaPaso" style="text-align:left">Pasaron más de 10 minutos: quizá ya no estás donde pagaste. Por eso el lugar no se pone solo.</p>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const campoLugar = montarCampoLugar($('#prLugar'), { simple: true, buscar: !yaPaso, sinTit: yaPaso ? '¿Dónde fue?' : 'Sin lugar', sinSub: yaPaso ? 'Elige el lugar, si quieres' : 'No aparecerá en el mapa' });
      /* --- ¿Fue un viaje? Lo dicen el sitio donde está y el monto --- */
      const rutas = !habitual || habitual === 'Transporte' ? ordenarRutas(estado.rutas, estado.transacciones, hoyISO()) : [];
      const motivo = crearMotivo();
      let viaje = null;   // { lista, elegida, lugar } mientras se pregunta por el viaje
      const verViaje = si => { $('#prViaje').hidden = !si; $('#prNormal').hidden = si; const p = $('#prYaPaso'); if (p) p.hidden = si; pintarModo(); };
      /* --- Un pasaje sin ruta conocida: ¿de dónde vienes? --- */
      let origen = null;
      const esPasaje = () => $('#prViaje').hidden && f.categoria === 'Transporte';
      const pintarBoton = () => {
        const sin = esPasaje() && !!origen && !origen.conOrigen(), b = $('#prGuardar');
        b.textContent = sin ? 'Guardar sin origen' : 'Guardar';
        b.classList.toggle('btn-primario', !sin); b.classList.toggle('btn-borde', sin);
      };
      function pintarModo() {
        const si = esPasaje();
        if (si && !origen) origen = montarViajeNuevo($('#prOrigen'), { monto: () => pago.cent, aqui: !yaPaso, alCambiar: () => { if (origen) pintarBoton(); } });
        $('#prOrigen').hidden = !si;
        campoLugar.mostrar(!si);
        if ($('#prQueCampo')) $('#prQueCampo').hidden = si;
        pintarBoton();
      }
      const pintarViaje = () => {
        $('#prViaje').innerHTML = `<span class="etiqueta">¿Qué viaje fue?</span>
          ${viaje.lista.map((r, i) => filaRuta(r, { attr: `data-viaje="${i}" aria-pressed="${r === viaje.elegida}"`, sel: r === viaje.elegida,
            meta: viaje.lugar && r.puntos.at(-1) === viaje.lugar.id ? `Estás en ${viaje.lugar.nombre} · ${MEDIOS[r.medio].nombre.toLowerCase()}` : undefined })).join('')}
          ${viaje.elegida && viaje.elegida.precio_cent !== pago.cent ? `<div class="aviso bien">Pagaste ${diferencia(pago.cent, viaje.elegida.precio_cent)} que siempre. <strong>El precio de la ruta sigue en ${soles(viaje.elegida.precio_cent)}.</strong></div><div data-motivo-aqui></div>` : ''}
          <div class="error-campo" id="prErrViaje" aria-live="polite"></div>
          <div class="lista"><button type="button" class="mov" data-otro-viaje><span class="tj-ico" aria-hidden="true">${icono.pin(19)}</span>
            <span class="izq"><span class="desc" style="display:block">Fue otro viaje</span><span class="meta completa" style="display:block">Elegir de dónde vienes</span></span></button><button type="button" class="mov" data-no-viaje><span class="tj-ico" aria-hidden="true">${icono.buscar(19)}</span>
            <span class="izq"><span class="desc" style="display:block">No fue un pasaje</span><span class="meta completa" style="display:block">Elegir otra categoría</span></span></button></div>`;
        $('#prViaje [data-motivo-aqui]')?.replaceWith(motivo.el);
      };
      const preguntarViaje = async () => {
        let aqui = null, lugar = null;
        if (!yaPaso && await puedeUbicar()) {
          // Se espera un momento: si tarda, se propone solo por el monto
          aqui = await Promise.race([ubicacionActual({ timeout: 4000, maximumAge: 60000 }).catch(() => null), new Promise(r => setTimeout(() => r(null), 3000))]);
          lugar = aqui && lugarEn(estado.lugares, aqui);
        }
        if (!hoja.isConnected) return;
        const p = proponerRutas(rutas, pago.cent, lugar ? lugar.id : aqui ? OTRO_SITIO : '');
        const llega = lugar && p.lista.some(r => r.puntos.at(-1) === lugar.id);
        // En otro sitio conocido (una tienda) el mismo monto no hace un viaje
        if (!p.lista.length || (aqui && !llega && habitual !== 'Transporte')) { verViaje(false); return; }
        viaje = { lista: p.lista.slice(0, 3), elegida: p.elegida, lugar };
        pintarViaje();
      };
      if (rutas.length) {
        $('#prViaje').innerHTML = '<p class="ayuda" style="text-align:left">Viendo si fue un viaje…</p>';
        verViaje(true);
        preguntarViaje().catch(e => { console.warn(e); verViaje(false); });
      }
      $('#prViaje').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-no-viaje')) { viaje = null; if (f.categoria === 'Transporte') f.categoria = null; verViaje(false); pintarCats(); return; }
        if (b.hasAttribute('data-otro-viaje')) { viaje = null; f.categoria = 'Transporte'; verViaje(false); pintarCats(); return; }
        if (b.dataset.viaje === undefined) return;
        viaje.elegida = viaje.lista[Number(b.dataset.viaje)];
        pintarViaje();
      });

      const pintarCats = () => {
        let cats = [habitual, ...frecuentes].filter(Boolean);
        if (!f.todas) {
          cats = cats.slice(0, habitual ? 2 : 5);
          if (f.categoria && !cats.includes(f.categoria)) cats = [f.categoria, ...cats.slice(0, -1)];
        }
        $('#prCats').innerHTML = cats.map(c => `<button type="button" class="chip" role="radio" aria-checked="${c === f.categoria}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')
          + (f.todas ? '' : '<button type="button" class="chip" data-todas>Todas…</button>');
        pintarModo();
      };
      pintarCats();
      $('#prCats').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-todas')) f.todas = true;
        else { f.categoria = b.dataset.cat; f.todas = false; $('#prErrCat').textContent = ''; }
        pintarCats();
      });
      $('#prQue')?.addEventListener('input', () => { $('#prErrQue').textContent = ''; });
      $('#prAlc')?.addEventListener('click', e => {
        const b = e.target.closest('[data-alc]');
        if (!b) return;
        salio = !!b.dataset.alc;
        $('#prAlc').querySelectorAll('[data-alc]').forEach(y => y.setAttribute('aria-checked', String(y === b)));
        $('#prErrAlc').textContent = '';
      });
      $('#prGuardar').addEventListener('click', async e => {
        if (falta && salio === null) { $('#prErrAlc').textContent = 'Dinos si la sacaste de la alcancía'; $('#prErrAlc').scrollIntoView({ block: 'center' }); return; }
        if (falta) responderAlcancia(x, salio);
        if (!$('#prViaje').hidden) {
          const r = viaje?.elegida;
          if (!r) { if (viaje) $('#prErrViaje').textContent = 'Elige el viaje, o toca “No fue un pasaje”'; return; }
          const l = estado.lugares.find(y => y.id === r.puntos.at(-1)), boton = e.currentTarget;
          boton.disabled = true;
          try {
            const nombre = nombreRuta(r.puntos, estado.lugares);
            await guardarDirecto(x, 'Transporte', { descripcion: nombre, ubicacion: l ? { lat: l.lat, lng: l.lng, lugar_id: l.id } : null,
              motivo: r.precio_cent !== pago.cent ? motivo.valor() : '',
              viaje: escribirViaje({ medio: r.medio, puntos: r.puntos }, pago.cent), texto: `${nombre}, ${soles(pago.cent)} anotado` });
            cerrarHojaYVolver();
          } catch (err) { console.error(err); aviso('No se pudo guardar'); boton.disabled = false; }
          return;
        }
        if (esPasaje()) {
          const boton = e.currentTarget;
          boton.disabled = true;
          try {
            const r = await origen.preparar(pago.cent), guardada = r.rutas.length ? r.rutas.length > 1 ? ', con su ruta y su vuelta' : ', con su ruta' : '';
            await guardarDirecto(x, 'Transporte', { descripcion: r.nombre || (pago.quien ? '' : 'Pasaje'), ubicacion: r.ubicacion, viaje: r.viaje, motivo: r.motivo, mas: r.rutas,
              texto: r.nombre ? `${r.nombre}, ${soles(pago.cent)} anotado${guardada}` : undefined });
            origen.cerrar();
            cerrarHojaYVolver();
          } catch (err) { console.error(err); aviso('No se pudo guardar'); boton.disabled = false; }
          return;
        }
        const btn = e.currentTarget, descripcion = $('#prQue')?.value.trim().replace(/\s+/g, ' ');
        if ($('#prQue') && !descripcion) { $('#prErrQue').textContent = 'Escribe en qué fue'; $('#prQue').focus(); return; }
        if (!f.categoria) { $('#prErrCat').textContent = 'Elige una categoría'; return; }
        btn.disabled = true;
        try {
          await guardarDirecto(x, f.categoria, { descripcion, ubicacion: await campoLugar.valor(f.categoria) });
          cerrarHojaYVolver();
        } catch (err) {
          console.error(err);
          aviso('No se pudo guardar');
          btn.disabled = false;
        }
      });
    },
  });
}
