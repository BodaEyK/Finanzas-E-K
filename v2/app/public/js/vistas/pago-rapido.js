/* ============================================================
   Anotar un pago recién hecho, desde la notificación del celular.
   Llega lleno: monto, categoría de la última vez y dónde estás.
   ============================================================ */

import { estado } from '../estado.js';
import { porRevisar, categoriaHabitual } from '../revisar.js';
import { esMiNombre } from '../constancia.js';
import { categoriasDe } from '../categorias.js';
import { categoriasFrecuentes } from '../calculos.js';
import { centimosATexto, esc } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, hayHojaAbierta, aviso } from '../ui.js';
import { montarCampoLugar } from './lugar-campo.js';
import { guardarDirecto, MINUTOS_AQUI, APP } from './por-revisar.js';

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
  const yaPaso = Date.now() - Date.parse(x.aviso.recibido_en) > MINUTOS_AQUI * 60_000;

  abrirHoja({
    titulo: pago.quien ? `${medio || 'Pago'} a ${pago.quien}` : `Pago con ${medio || 'tu cuenta'}`,
    cuerpo: `
      <div class="monto-grande"><span aria-hidden="true">S/</span><output class="pr-monto" aria-label="Monto">${centimosATexto(pago.cent)}</output></div>
      ${pago.quien ? '' : `<div class="campo"><label for="prQue">¿En qué fue?</label>
        <input id="prQue" class="entrada" maxlength="120" placeholder="Ej: Almuerzo" autocomplete="off" />
        <div id="prErrQue" class="error-campo" aria-live="polite"></div>
        ${x.app === 'sip' ? '<p class="ayuda" style="text-align:left">Sip no avisa a quién pagaste. Si prefieres, comparte el voucher y se llena solo.</p>' : ''}</div>`}
      <div class="campo"><div class="chips" id="prCats" role="radiogroup" aria-label="Categoría"></div>
        <div id="prErrCat" class="error-campo" aria-live="polite"></div></div>
      <div id="prLugar"></div>
      <button type="button" class="btn btn-primario btn-bloque" id="prGuardar">Guardar</button>
      ${yaPaso ? '<p class="ayuda" style="text-align:left">Pasaron más de 10 minutos: quizá ya no estás donde pagaste. Por eso el lugar no se pone solo.</p>' : ''}`,
    alMontar: hoja => {
      const $ = s => hoja.querySelector(s);
      const campoLugar = montarCampoLugar($('#prLugar'), { simple: true, buscar: !yaPaso, sinTit: yaPaso ? '¿Dónde fue?' : 'Sin lugar', sinSub: yaPaso ? 'Elige el lugar, si quieres' : 'No aparecerá en el mapa' });
      const pintarCats = () => {
        let cats = [habitual, ...frecuentes].filter(Boolean);
        if (!f.todas) {
          cats = cats.slice(0, habitual ? 2 : 5);
          if (f.categoria && !cats.includes(f.categoria)) cats = [f.categoria, ...cats.slice(0, -1)];
        }
        $('#prCats').innerHTML = cats.map(c => `<button type="button" class="chip" role="radio" aria-checked="${c === f.categoria}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')
          + (f.todas ? '' : '<button type="button" class="chip" data-todas>Todas…</button>');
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
      $('#prGuardar').addEventListener('click', async e => {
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
