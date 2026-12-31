/* ============================================================
   Registro rápido (hoja inferior) — crear y editar movimientos
   Pensado para una mano: tipo → descripción (con sugerencias) →
   monto → categoría. Fecha, evento y notas son opcionales.
   ============================================================ */

import { hora12, horaDe, enLocal } from '../momento.js';
import { estado, guardarTransaccion, borrarTransaccion, restaurarTransaccion, guardarJuntos, nombreDe } from '../estado.js';
import { ofrecerCompraDeGasto } from './negocio-catalogo.js';
import { categoriasDe } from '../categorias.js';
import { sugerenciasDescripcion, categoriasFrecuentes, pareceProducto } from '../calculos.js';
import { soles, aCentimos, centimosATexto, hoyISO, fechaBoton, esc, normalizar, fechaCorta } from '../formato.js';
import { abrirHoja, cerrarHojaYVolver, aviso } from '../ui.js';
import { icono } from '../iconos.js';
import { abrirEscaner } from './escanear.js';
import { abrirBoleta } from './boleta.js';
import { montarCampoLugar } from './lugar-campo.js';
import { montarCampoViaje } from './viaje-campo.js';
import { montarRapidas } from './rutas.js';
import { viajeDe, conMotivo, SIN_RUTA } from '../rutas.js';
import { montarCampoEvento } from './evento-campo.js';
import { montarCampoPago, tarjetasActivas } from './pago-campo.js';
import { abrirPagar } from './tarjeta.js';
import { misPersonas, personaDe, nombrePila } from '../personas.js';
import { cajaDe } from '../negocio.js';
import { pasoDe } from '../cuentas.js';
import { puedeAdjuntar, adjuntarA, preguntarPaso } from './adjuntar.js';
import { htmlSegmento, conectarSegmento } from './negocio-comun.js';
import { ultimoCambio, leerCambio, aSoles, recurrenteDe, parecePagoTarjeta, cicloDe, previoDe } from '../tarjeta.js';

const CHIPS_VISIBLES = 6;

/** existente: movimiento a editar. previo: datos para precargar uno nuevo (ej. desde el QR de una boleta).
    opciones.yaPaso: el gasto fue hace rato; no se le pone el lugar donde estás ahora.
    opciones.alGuardar(fila): después de guardar (ej. marcar el aviso revisado).
    opciones.lugarAbierto: abre directo la elección de lugar (desde "Ponerles lugar"). */
export function abrirRegistro(existente = null, previo = null, opciones = {}) {
  const editando = !!existente;
  const base = existente || previo;
  const f = {
    id: existente?.id || null,
    tipo: base?.tipo || 'Gasto',
    descripcion: base?.descripcion || '',
    // Una compra en dólares se escribe en dólares; los soles salen del tipo de cambio
    usd: !!base?.usd_cent,
    monto: base?.usd_cent ? centimosATexto(base.usd_cent) : base?.monto_cent ? centimosATexto(base.monto_cent) : '',
    categoria: base?.categoria || null,
    fecha: base?.fecha || hoyISO(),
    evento: base?.evento || '',
    // '' = no se puso: vale la hora en que se anota, si es del mismo día
    hora: base?.hora || '',
    notas: base?.notas || '',
    // '' = yo. Siempre empieza en "Yo": lo de otra persona se elige cada vez
    persona_id: base?.persona_id || '',
    todasCats: false,
    mostrarEvento: !!base?.evento,
    mostrarNotas: !!base?.notas,
    // Producto vinculado: un gasto sin boleta cuenta en la pestaña Productos
    producto_id: existente?.producto_id || '',
    cantidad: existente?.cantidad || 0,
    puedeProducto: !existente?.boleta_id && estado.productos.length > 0,
  };

  const personas = misPersonas();
  if (f.persona_id && !personas.some(p => p.id === f.persona_id)) { const p = personaDe(f.persona_id); if (p) personas.push(p); }
  const sugerencias = sugerenciasDescripcion(estado.transacciones);

  const autor = editando && existente.creado_por
    ? `<p class="ayuda">Registrado por ${esc(nombreDe(existente.creado_por))}${existente.modificado_por && existente.modificado_por !== existente.creado_por ? ` · editado por ${esc(nombreDe(existente.modificado_por))}` : ''}</p>`
    : '';

  abrirHoja({
    titulo: editando ? 'Editar movimiento' : 'Nuevo movimiento',
    cuerpo: `
      <form id="fReg" novalidate autocomplete="off">
        ${editando || previo ? '' : `<div id="rRapidas" class="rt-rapidas"></div><button type="button" class="btn btn-secundario btn-bloque" id="rEscanear">${icono.camara(20)}Escanear una boleta</button>`}
        ${editando && existente.boleta_id && estado.boletas.some(b => b.id === existente.boleta_id)
          ? `<button type="button" class="aviso info" id="rVerBoleta" style="text-align:left;display:flex;align-items:center;gap:8px">${icono.recibo(18)}<span>Viene de una boleta escaneada. <strong>Ver o editar la boleta</strong></span></button>` : ''}
        ${editando && puedeAdjuntar(existente) ? `<button type="button" class="btn btn-secundario btn-bloque" id="rAdjuntar">${icono.recibo(20)}Adjuntar boleta</button>` : ''}
        <div class="segmento tipo" role="radiogroup" aria-label="Tipo de movimiento">
          <button type="button" role="radio" data-valor="Gasto">Gasto</button>
          <button type="button" role="radio" data-valor="Ingreso">Ingreso</button>
        </div>
        ${personas.length ? `<div class="campo"><span class="etiqueta" id="rQuienEt"></span>
          ${htmlSegmento('rQuien', 'De quién es', [['', 'Yo'], ...personas.map(p => [p.id, nombrePila(p)])], f.persona_id)}</div>` : ''}

        <div class="campo">
          <label for="rDesc">Descripción</label>
          <input id="rDesc" class="entrada" maxlength="120" enterkeyhint="next" placeholder="Ej: Supermercado, Sueldo, Pasaje" value="${esc(f.descripcion)}" aria-describedby="eDesc" />
          <div id="rSug" class="sugerencias" hidden></div>
          <button type="button" class="aviso info" id="rProdSug" hidden style="text-align:left;display:flex;align-items:center;gap:8px;margin-top:8px;width:100%"></button>
          <button type="button" class="aviso info" id="rEsPago" hidden style="text-align:left;margin-top:8px;width:100%"><strong>¿Es el pago de tu tarjeta?</strong> Toca para registrarlo ahí: así no se cuenta dos veces.</button>
          <div id="eDesc" class="error-campo" aria-live="polite"></div>
        </div>

        <div class="campo">
          <div class="segmento" id="rMoneda" role="radiogroup" aria-label="Moneda" hidden>
            <button type="button" role="radio" data-moneda="pen">Soles</button>
            <button type="button" role="radio" data-moneda="usd">Dólares</button>
          </div>
          <label for="rMonto">Monto</label>
          <div class="monto-grande">
            <span aria-hidden="true" id="rSimbolo">S/</span>
            <input id="rMonto" inputmode="decimal" enterkeyhint="done" placeholder="0.00" value="${esc(f.monto)}" aria-describedby="eMonto" />
          </div>
          <div id="eMonto" class="error-campo" aria-live="polite"></div>
          <div id="rCambioCampo" hidden>
            <div class="dos-col">
              <div class="campo"><label for="rCambio">Tipo de cambio</label>
                <input id="rCambio" class="entrada" inputmode="decimal" aria-describedby="rCambioA" /></div>
              <div class="campo"><label for="rSoles">En soles, aprox.</label>
                <output id="rSoles" class="entrada salida" for="rMonto rCambio"></output></div>
            </div>
            <p class="ayuda" id="rCambioA" style="text-align:left;margin:8px 0">El tipo de cambio lo puedes corregir. La app recuerda el último que usaste.</p>
            <div class="aviso warn">El monto exacto lo pone el banco al pagar. Si cambia, se ajusta ese día.</div>
          </div>
        </div>

        <div class="campo" id="rViajeCampo" hidden>
          <span class="etiqueta">Recorrido</span>
          <div id="rViaje" class="vj-campo"></div>
          <div id="eViaje" class="error-campo" aria-live="polite" tabindex="-1"></div>
        </div>

        <div class="campo" id="rLugarCampo">
          <span class="etiqueta">Lugar</span>
          <div id="rLugar"></div>
        </div>

        <fieldset class="campo" style="border:0;padding:0;margin:0">
          <legend class="etiqueta" style="margin-bottom:8px">Categoría</legend>
          <div id="rCats" class="chips" role="radiogroup" aria-describedby="eCat"></div>
          <div id="eCat" class="error-campo" aria-live="polite"></div>
        </fieldset>

        <div id="rPago"></div>
        <div id="ePago" class="error-campo" aria-live="polite" tabindex="-1"></div>

        <div class="chips">
          <label class="chip" style="position:relative;cursor:pointer">
            ${icono.calendario(18)}<span id="rFechaTxt">${esc(fechaBoton(f.fecha))}</span>
            <input id="rFecha" type="date" value="${f.fecha}" max="2100-12-31" aria-label="Fecha"
              style="position:absolute;inset:0;opacity:0;width:100%;cursor:pointer" />
          </label>
          <label class="chip" style="position:relative;cursor:pointer">
            ${icono.reloj(18)}<span id="rHoraTxt"></span>
            <input id="rHora" type="time" aria-label="Hora" class="ct-fecha" />
          </label>
          <button type="button" class="chip" id="rBtnEvento" aria-expanded="${f.mostrarEvento}">${icono.etiqueta(18)}Evento</button>
          <button type="button" class="chip" id="rBtnNotas" aria-expanded="${f.mostrarNotas}">${icono.nota(18)}Notas</button>
          ${f.puedeProducto ? `<button type="button" class="chip" id="rBtnProd" aria-expanded="${!!f.producto_id}">${icono.bolsa(18)}Producto</button>` : ''}
        </div>

        <div class="campo" id="rProdCampo" hidden>
          <span class="etiqueta">Producto <span class="ayuda">(así cuenta en la pestaña Productos)</span></span>
          <div id="rProdCaja"></div>
        </div>

        <div class="campo" id="rEventoCampo" ${f.mostrarEvento ? '' : 'hidden'}>
          <span class="etiqueta">Evento</span>
          <div id="rEvento"></div>
        </div>

        <div class="campo" id="rNotasCampo" ${f.mostrarNotas ? '' : 'hidden'}>
          <label for="rNotas">Notas</label>
          <textarea id="rNotas" class="entrada" maxlength="500" rows="3">${esc(f.notas)}</textarea>
        </div>
        ${autor}
      </form>`,
    pie: `
      <button type="submit" form="fReg" class="btn btn-primario btn-bloque" id="rGuardar">${editando ? 'Guardar cambios' : 'Guardar'}</button>
      ${editando
        ? `<button type="button" class="btn btn-peligro btn-bloque" id="rBorrar">${icono.basura(18)}Eliminar movimiento</button>`
        : '<p class="ayuda">Se guarda en el teléfono al instante y se sincroniza solo.</p>'}`,
    alMontar: hoja => montar(hoja, f, existente, sugerencias, opciones, base),
  });
}

function montar(hoja, f, existente, sugerencias, opciones = {}, base = null) {
  const $ = sel => hoja.querySelector(sel);
  $('#rEscanear')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(abrirEscaner, 300); });
  $('#rAdjuntar')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => adjuntarA(existente), 300); });
  $('#rVerBoleta')?.addEventListener('click', () => { cerrarHojaYVolver(); setTimeout(() => abrirBoleta(existente.boleta_id), 300); });
  const form = $('#fReg');
  const inDesc = $('#rDesc'), inMonto = $('#rMonto'), inFecha = $('#rFecha');
  const cajaSug = $('#rSug'), cajaCats = $('#rCats');

  /* --- Lugar (solo gastos) --- */
  const campoLugar = montarCampoLugar($('#rLugar'), { existente, abierto: !!opciones.lugarAbierto, buscar: !opciones.yaPaso, preguntar: !existente && opciones.yaPaso === undefined });

  /* --- Con qué se pagó (solo gastos) y moneda --- */
  const inCambio = $('#rCambio');
  const puedeDolares = !existente?.boleta_id;
  // El cambio con el que se guardó: si no se toca, los soles quedan exactos
  const cambioPrevio = base?.usd_cent ? base.monto_cent / base.usd_cent : null;
  let cambioTocado = false;
  const enDolares = () => f.usd && f.tipo === 'Gasto' && !!campoPago.tarjeta();
  const solesDe = usdCent => {
    const c = cambioPrevio && !cambioTocado ? cambioPrevio : leerCambio(inCambio.value);
    return c && usdCent ? aSoles(usdCent, c) : null;
  };
  const pintarMoneda = () => {
    const usd = enDolares();
    $('#rMoneda').hidden = !(puedeDolares && f.tipo === 'Gasto' && campoPago.tarjeta());
    hoja.querySelectorAll('[data-moneda]').forEach(b => b.setAttribute('aria-checked', String((b.dataset.moneda === 'usd') === usd)));
    $('#rSimbolo').textContent = usd ? '$' : 'S/';
    $('#rCambioCampo').hidden = !usd;
    $('#rPago').classList.toggle('en-dolares', usd);
    if (usd) $('#rSoles').textContent = soles(solesDe(aCentimos(inMonto.value)) || 0);
  };
  const ponerMoneda = usd => { f.usd = usd; inMonto.placeholder = '0.00'; pintarMoneda(); inMonto.focus(); };
  const campoPago = montarCampoPago($('#rPago'), {
    inicial: base ? { ...base, caja: existente ? cajaDe(existente, estado.transacciones) : null, alcancia: existente ? pasoDe(existente, estado.cuenta_movs) : base.alcancia || null } : {}, nuevo: !existente, persona: f.persona_id, fecha: f.fecha, tipo: f.tipo,
    monto: () => f.usd ? 0 : aCentimos(inMonto.value) || 0,
    alCambiar: () => { $('#ePago').textContent = ''; pintarMoneda(); },
    alDolares: puedeDolares ? () => { ponerMoneda(true); $('#rMoneda').scrollIntoView({ block: 'center' }); } : null,
  });
  inCambio.value = cambioPrevio ? String(Math.round(cambioPrevio * 1000) / 1000) : String(ultimoCambio(estado.transacciones, estado.tarjeta_pagos));
  inCambio.addEventListener('input', () => { cambioTocado = true; $('#eMonto').textContent = ''; pintarMoneda(); });
  inMonto.addEventListener('input', () => { pintarMoneda(); campoPago.refrescar(); campoViaje.refrescar(); });

  /* --- Recorrido de un pasaje: de dónde a dónde (el lugar del gasto es su destino) --- */
  let nombreAuto = '';
  const campoViaje = montarCampoViaje($('#rViaje'), {
    inicial: existente ? viajeDe(existente) : null,
    // Recién pagado: está en el destino. A mano: solo se ofrece, y si fue hoy
    nuevoViaje: existente ? null : () => ({ aqui: opciones.yaPaso === false, ofrecerAqui: opciones.yaPaso === undefined && f.fecha === hoyISO() }),
    monto: () => enDolares() ? solesDe(aCentimos(inMonto.value)) || 0 : aCentimos(inMonto.value) || 0,
    alCambiar: r => {
      $('#eViaje').textContent = '';
      if (r) {
        if (!inDesc.value.trim()) { inDesc.value = campoViaje.nombre(r); $('#eDesc').textContent = ''; }
        if (!inMonto.value.trim() && r.precio_cent) { inMonto.value = centimosATexto(r.precio_cent); $('#eMonto').textContent = ''; pintarMoneda(); campoPago.refrescar(); }
      }
      // El recorrido nuevo le da nombre al gasto, si no se escribió otro
      const nombre = campoViaje?.nombreNuevo();
      if (nombre && (!inDesc.value.trim() || inDesc.value === nombreAuto)) { inDesc.value = nombreAuto = nombre.slice(0, inDesc.maxLength > 0 ? inDesc.maxLength : 120); $('#eDesc').textContent = ''; }
      pintarViaje();
    },
  });
  $('#rViaje').addEventListener('input', () => { $('#eViaje').textContent = ''; });
  const esPasaje = () => f.tipo === 'Gasto' && f.categoria === 'Transporte';
  const pintarViaje = () => {
    $('#rViajeCampo').hidden = !esPasaje();
    const conRuta = esPasaje() && campoViaje.hay();
    $('#rLugarCampo').hidden = f.tipo !== 'Gasto' || conRuta;
    campoLugar.mostrar(f.tipo === 'Gasto' && !conRuta);
  };
  $('#rMoneda').addEventListener('click', e => { const b = e.target.closest('[data-moneda]'); if (b) ponerMoneda(b.dataset.moneda === 'usd'); });

  /* El pago mensual anotado a la antigua se contaría dos veces */
  const esPago = $('#rEsPago');
  const pintarEsPago = () => {
    const t = !existente && !f.persona_id && f.tipo === 'Gasto' && parecePagoTarjeta(inDesc.value)
      ? tarjetasActivas().find(x => f.fecha.slice(0, 7) >= cicloDe(x, x.desde) || previoDe(x, estado.transacciones).resto > 0) : null;
    esPago.hidden = !t;
    esPago.dataset.tj = t?.id || '';
  };
  inDesc.addEventListener('input', pintarEsPago);
  esPago.addEventListener('click', () => {
    const t = estado.tarjetas.find(x => x.id === esPago.dataset.tj);
    cerrarHojaYVolver();
    if (t) setTimeout(() => abrirPagar(t), 300);
  });

  /* --- Tipo --- */
  const pintarTipo = () => {
    hoja.querySelectorAll('.segmento.tipo button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.valor === f.tipo)));
    if ($('#rQuienEt')) $('#rQuienEt').textContent = f.tipo === 'Gasto' ? '¿Quién pagó?' : '¿Quién lo recibió?';
    campoPago.ponerTipo(f.tipo);
    $('#ePago').textContent = '';
    pintarMoneda();
    pintarEsPago();
  };
  hoja.querySelectorAll('.segmento.tipo button').forEach(b => b.addEventListener('click', () => {
    if (f.tipo === b.dataset.valor) return;
    f.tipo = b.dataset.valor;
    if (f.categoria && !categoriasDe(f.tipo).includes(f.categoria)) f.categoria = null;
    pintarTipo(); pintarCats();
  }));

  conectarSegmento(hoja, 'rQuien', id => { f.persona_id = id; campoPago.ponerPersona(id); $('#ePago').textContent = ''; pintarMoneda(); pintarEsPago(); });

  /* --- Categorías: las más usadas primero --- */
  function pintarCats() {
    pintarViaje();
    const todas = categoriasFrecuentes(estado.transacciones, f.tipo, categoriasDe(f.tipo));
    let visibles = f.todasCats ? todas : todas.slice(0, CHIPS_VISIBLES);
    if (f.categoria && !visibles.includes(f.categoria)) visibles = [f.categoria, ...visibles.slice(0, CHIPS_VISIBLES - 1)];
    cajaCats.innerHTML = visibles.map(c =>
      `<button type="button" class="chip" role="radio" aria-checked="${c === f.categoria}" data-cat="${esc(c)}">${esc(c)}</button>`
    ).join('') + (todas.length > visibles.length
      ? `<button type="button" class="chip" data-todas>Todas…</button>` : '');
  }
  cajaCats.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-todas')) { f.todasCats = true; pintarCats(); return; }
    f.categoria = b.dataset.cat;
    $('#eCat').textContent = '';
    pintarCats();
  });

  /* --- Sugerencias de descripción --- */
  function pintarSug() {
    const q = normalizar(inDesc.value);
    if (q.length < 2) { cajaSug.hidden = true; return; }
    const lista = sugerencias
      .filter(s => normalizar(s.descripcion).includes(q) && normalizar(s.descripcion) !== q)
      .slice(0, 4);
    if (!lista.length) { cajaSug.hidden = true; return; }
    cajaSug.innerHTML = lista.map((s, i) => `
      <button type="button" data-i="${i}">
        <span class="s1">${esc(s.descripcion)}</span>
        <span class="s2">${esc(s.categoria)} · último ${esc(soles(s.ultimo))} · ${s.veces}×</span>
      </button>`).join('');
    cajaSug._lista = lista;
    cajaSug.hidden = false;
  }
  inDesc.addEventListener('input', () => { $('#eDesc').textContent = ''; pintarSug(); });
  inDesc.addEventListener('blur', () => setTimeout(() => { cajaSug.hidden = true; }, 150));
  cajaSug.addEventListener('pointerdown', e => e.preventDefault()); // no perder el foco al tocar
  cajaSug.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    const s = cajaSug._lista[Number(b.dataset.i)];
    inDesc.value = s.descripcion;
    f.tipo = s.tipo; f.categoria = s.categoria;
    pintarTipo(); pintarCats();
    cajaSug.hidden = true;
    if (!inMonto.value && !enDolares()) inMonto.placeholder = centimosATexto(s.ultimo);
    inMonto.focus();
  });
  inDesc.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inMonto.focus(); } });

  /* --- Monto: si lo dejan vacío con una sugerencia, se usa el último monto --- */
  inMonto.addEventListener('input', () => { $('#eMonto').textContent = ''; inMonto.removeAttribute('aria-invalid'); });

  /* --- Fecha --- */
  const ponerFecha = fecha => {
    f.fecha = inFecha.value = fecha;
    $('#rFechaTxt').textContent = fechaBoton(f.fecha);
    campoPago.ponerFecha(f.fecha); $('#ePago').textContent = '';
    campoLugar.deOtroDia(f.fecha !== hoyISO());
    pintarEsPago();
    pintarHora();
    rapidas?.pintar();
  };
  const rapidas = $('#rRapidas') ? montarRapidas($('#rRapidas'), { leer: () => f.fecha, poner: ponerFecha }) : null;
  inFecha.addEventListener('change', () => { if (inFecha.value) ponerFecha(inFecha.value); });
  campoLugar.deOtroDia(f.fecha !== hoyISO());

  /* --- Hora: la de ahora o la que tenía; de otro día, se puede poner --- */
  const inHora = $('#rHora');
  function pintarHora() {
    const hm = f.hora || (existente ? horaDe({ ...existente, hora: '', fecha: f.fecha }) : f.fecha === hoyISO() ? enLocal(Date.now()).hm : '');
    $('#rHoraTxt').textContent = hm ? hora12(hm) : 'Poner hora';
    inHora.value = hm;
  }
  inHora.addEventListener('change', () => { f.hora = inHora.value; pintarHora(); });
  pintarHora();

  /* --- Evento y notas (se despliegan) --- */
  const desplegar = (btn, campo, input) => btn.addEventListener('click', () => {
    const abrir = campo.hidden;
    campo.hidden = !abrir;
    btn.setAttribute('aria-expanded', String(abrir));
    if (abrir) input?.focus();
  });
  const campoEvento = montarCampoEvento($('#rEvento'), f.evento);
  desplegar($('#rBtnEvento'), $('#rEventoCampo'));
  desplegar($('#rBtnNotas'), $('#rNotasCampo'), $('#rNotas'));

  /* --- Producto vinculado (solo gastos sin boleta) --- */
  const prodSug = $('#rProdSug'), prodCampo = $('#rProdCampo'), prodCaja = $('#rProdCaja'), btnProd = $('#rBtnProd');
  let buscandoProd = false;
  const productoDe = id => estado.productos.find(p => p.id === id);
  function pintarProducto() {
    if (!f.puedeProducto) return;
    const gasto = f.tipo === 'Gasto';
    btnProd.hidden = !gasto;
    const p = productoDe(f.producto_id);
    // Sugerencia automática: la descripción se parece a un producto conocido
    const sugerido = gasto && !p && !buscandoProd && inDesc.value.trim().length >= 4
      ? estado.productos.find(x => pareceProducto(inDesc.value, x)) : null;
    prodSug.hidden = !sugerido;
    if (sugerido) {
      prodSug.innerHTML = `${icono.bolsa(18)}<span>¿Es <strong>${esc(sugerido.nombre)}</strong>? Toca para vincularlo y que cuente en Productos.</span>`;
      prodSug.dataset.id = sugerido.id;
    }
    prodCampo.hidden = !gasto || (!p && !buscandoProd);
    btnProd.setAttribute('aria-expanded', String(!prodCampo.hidden));
    if (prodCampo.hidden) return;
    if (p) {
      prodCaja.innerHTML = `
        <div class="lista"><div class="mov" style="cursor:default">
          <span class="izq"><span class="desc" style="display:block">${esc(p.nombre)}</span><span class="meta" style="display:block">${esc(p.categoria)}</span></span>
          <button type="button" class="btn-icono" id="rProdQuitar" aria-label="Quitar producto">${icono.cerrar(18)}</button>
        </div></div>
        <div class="campo" style="margin-top:10px">
          <label for="rProdCant">Cantidad <span class="ayuda">(opcional; sirve para saber el precio por unidad)</span></label>
          <input id="rProdCant" class="entrada" inputmode="decimal" placeholder="1" value="${f.cantidad > 0 ? String(f.cantidad) : ''}" />
        </div>`;
      $('#rProdQuitar').addEventListener('click', () => { f.producto_id = ''; f.cantidad = 0; buscandoProd = false; pintarProducto(); });
      $('#rProdCant').addEventListener('input', e => {
        const n = Number.parseFloat(e.target.value.replace(',', '.'));
        f.cantidad = Number.isFinite(n) && n > 0 && n <= 10000 ? Math.round(n * 1000) / 1000 : 0;
      });
    } else {
      prodCaja.innerHTML = `
        <div class="buscador">${icono.buscar(18)}<input id="rProdBuscar" class="entrada" type="search" placeholder="Buscar en tus productos" aria-label="Buscar producto" /></div>
        <div class="lista" id="rProdLista" style="margin-top:8px"></div>`;
      const pintarLista = () => {
        const q = normalizar($('#rProdBuscar').value);
        const xs = estado.productos
          .filter(x => !q || normalizar(`${x.nombre} ${(x.alias || []).join(' ')}`).includes(q))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, 6);
        $('#rProdLista').innerHTML = xs.map(x => `
          <button type="button" class="mov" data-prod="${esc(x.id)}">
            <span class="izq"><span class="desc" style="display:block">${esc(x.nombre)}</span><span class="meta" style="display:block">${esc(x.categoria)}</span></span>
          </button>`).join('') || '<p class="ayuda" style="padding:12px 16px">Ningún producto con ese nombre. Los productos nuevos se crean al escanear una boleta.</p>';
      };
      $('#rProdBuscar').addEventListener('input', pintarLista);
      $('#rProdLista').addEventListener('click', e => {
        const b = e.target.closest('[data-prod]');
        if (!b) return;
        f.producto_id = b.dataset.prod; buscandoProd = false; pintarProducto();
      });
      pintarLista();
    }
  }
  if (f.puedeProducto) {
    btnProd.addEventListener('click', () => {
      if (f.producto_id || buscandoProd) { if (!f.producto_id) { buscandoProd = false; pintarProducto(); } return; }
      buscandoProd = true; pintarProducto(); $('#rProdBuscar')?.focus();
    });
    prodSug.addEventListener('click', () => { f.producto_id = prodSug.dataset.id; pintarProducto(); });
    inDesc.addEventListener('input', pintarProducto);
    hoja.querySelectorAll('.segmento.tipo button').forEach(b => b.addEventListener('click', pintarProducto));
    pintarProducto();
  }

  /* --- Guardar --- */
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const descripcion = inDesc.value.trim();
    let monto = aCentimos(inMonto.value);
    if (monto === null && !inMonto.value.trim() && inMonto.placeholder !== '0.00') monto = aCentimos(inMonto.placeholder);

    const usd_cent = enDolares() ? monto || 0 : 0;
    if (usd_cent) monto = solesDe(usd_cent);

    let primerError = null;
    const marcar = (input, caja, msg) => {
      caja.textContent = msg;
      if (input) input.setAttribute('aria-invalid', 'true');
      primerError = primerError || input || caja;
    };
    if (!descripcion) marcar(inDesc, $('#eDesc'), 'Escribe una descripción');
    if (usd_cent && !monto) marcar(inCambio, $('#eMonto'), 'Revisa el tipo de cambio (ej: 3.56)');
    else if (monto === null || monto <= 0) marcar(inMonto, $('#eMonto'), 'Escribe un monto mayor a 0 (ej: 12.50)');
    if (!f.categoria) marcar(null, $('#eCat'), 'Elige una categoría');
    const malPago = campoPago.error();
    if (malPago) marcar(null, $('#ePago'), malPago);
    const malViaje = esPasaje() ? campoViaje.error() : '';
    if (malViaje) marcar(null, $('#eViaje'), malViaje);
    if (primerError) { (primerError.focus ? primerError : cajaCats).scrollIntoView({ block: 'center', behavior: 'smooth' }); primerError.focus?.(); return; }

    const btn = $('#rGuardar');
    btn.disabled = true;
    try {
      const conRuta = esPasaje() && campoViaje.hay();
      const recorrido = conRuta ? await campoViaje.preparar(monto) : null;
      const ubicacion = f.tipo !== 'Gasto' ? null : conRuta ? recorrido.ubicacion : await campoLugar.valor(f.categoria);
      const viaje = conRuta ? recorrido.viaje : esPasaje() && existente?.viaje === SIN_RUTA ? SIN_RUTA : '';
      const pago = campoPago.hay ? campoPago.valor() : f.persona_id !== (base?.persona_id || '') ? { cuenta_id: '', tarjeta_id: '', canal: '', caja: null, alcancia: null } : {};
      // Un cobro que se repite queda unido a su pago recurrente, aunque se anote a mano
      const recurrente_id = base?.recurrente_id || (pago.tarjeta_id && recurrenteDe(descripcion, estado.recurrentes, pago.tarjeta_id)?.id) || '';
      const fila = await guardarTransaccion({
        ubicacion, viaje, ...pago, usd_cent, recurrente_id,
        persona_id: f.persona_id,
        id: f.id, tipo: f.tipo, descripcion, monto_cent: monto, categoria: f.categoria, fecha: f.fecha, hora: f.hora,
        evento: $('#rEventoCampo').hidden ? '' : campoEvento.valor(),
        notas: conMotivo(recorrido?.motivo, $('#rNotasCampo').hidden ? '' : $('#rNotas').value),
        ...(f.puedeProducto ? { producto_id: f.tipo === 'Gasto' ? f.producto_id : '', cantidad: f.tipo === 'Gasto' && f.producto_id ? f.cantidad : 0 } : {}),
      });
      if (recorrido?.rutas.length) await guardarJuntos(recorrido.rutas);
      campoPago.recordar();
      await opciones.alGuardar?.(fila);
      cerrarHojaYVolver();
      const cuando = fila.fecha === hoyISO() ? '' : ` (${fechaCorta(fila.fecha)})`;
      aviso(f.id ? 'Cambios guardados' : `${fila.tipo} de ${soles(fila.monto_cent)} guardado${cuando}`);
      // Un gasto que entra a la categoría Negocio: ofrecer anotar la compra en el negocio
      if ((!f.id || existente.categoria !== 'Negocio') && fila.tipo === 'Gasto' && fila.categoria === 'Negocio') setTimeout(() => ofrecerCompraDeGasto(fila), 350);
    } catch (err) {
      console.error(err);
      aviso('No se pudo guardar. Inténtalo de nuevo.');
      btn.disabled = false;
    }
  });

  /* --- Eliminar (con deshacer) --- */
  const btnBorrar = $('#rBorrar');
  if (btnBorrar) btnBorrar.addEventListener('click', async () => {
    cerrarHojaYVolver();
    const paso = pasoDe(existente, estado.cuenta_movs) ? await preguntarPaso(pasoDe(existente, estado.cuenta_movs)) : true;
    if (paso === null) return;
    const borrada = await borrarTransaccion(existente.id, { paso });
    if (borrada) aviso('Movimiento eliminado', { accion: 'Deshacer', alAccion: () => restaurarTransaccion(borrada), ms: 6000 });
  });

  pintarTipo();
  pintarCats();
  // Con rutas guardadas no se abre el teclado: las taparía
  if (!existente && !(rapidas && estado.rutas.length)) setTimeout(() => inDesc.focus(), 280);
}
